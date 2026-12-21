// SPDX-License-Identifier: GPL-3.0-or-later
// Mindfulness sessions are still marked experimental in Health Connect's library; only their minutes per day are read.
@file:OptIn(ExperimentalMindfulnessSessionApi::class)

package os.notesbook.health

import os.notesbook.health.log.FileLanguage
import android.content.Context
import android.content.pm.PackageManager
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.HealthConnectFeatures
import androidx.health.connect.client.feature.ExperimentalMindfulnessSessionApi
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.aggregate.AggregateMetric
import androidx.health.connect.client.records.ActiveCaloriesBurnedRecord
import androidx.health.connect.client.records.BodyFatRecord
import androidx.health.connect.client.records.DistanceRecord
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.FloorsClimbedRecord
import androidx.health.connect.client.records.HeartRateVariabilityRmssdRecord
import androidx.health.connect.client.records.HydrationRecord
import androidx.health.connect.client.records.MenstruationFlowRecord
import androidx.health.connect.client.records.MenstruationPeriodRecord
import androidx.health.connect.client.records.MindfulnessSessionRecord
import androidx.health.connect.client.records.Record
import androidx.health.connect.client.records.RestingHeartRateRecord
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.records.WeightRecord
import androidx.health.connect.client.request.AggregateGroupByPeriodRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import os.notesbook.health.log.DataDay
import os.notesbook.health.log.DataType
import os.notesbook.health.log.DayLog
import os.notesbook.health.log.Workout
import os.notesbook.health.log.dedupe
import os.notesbook.health.log.lastAndAverage
import os.notesbook.health.log.periodByDay
import os.notesbook.health.log.sleepByDay
import java.time.Instant
import java.time.LocalDate
import java.time.Period
import java.time.ZoneId
import kotlin.reflect.KClass

/** What one run read: the log's days (steps and workouts), and the days of each type with a file of its own. */
class HealthData(val log: List<DayLog>, val data: Map<DataType, List<DataDay>>)

/** Reads the Health Connect data the habits use. Read-only: the app never writes health data. */
class HealthReader(private val context: Context, private val client: HealthConnectClient) {

    companion object {
        /** The record each data type is read from. */
        private val RECORDS: Map<DataType, KClass<out Record>> = mapOf(
            DataType.STEPS to StepsRecord::class,
            DataType.EXERCISE to ExerciseSessionRecord::class,
            DataType.SLEEP to SleepSessionRecord::class,
            DataType.HYDRATION to HydrationRecord::class,
            DataType.WEIGHT to WeightRecord::class,
            DataType.RESTING_HEART_RATE to RestingHeartRateRecord::class,
            DataType.DISTANCE to DistanceRecord::class,
            DataType.ACTIVE_CALORIES to ActiveCaloriesBurnedRecord::class,
            DataType.MINDFULNESS to MindfulnessSessionRecord::class,
            DataType.HEART_RATE_VARIABILITY to HeartRateVariabilityRmssdRecord::class,
            DataType.BODY_FAT to BodyFatRecord::class,
            DataType.FLOORS_CLIMBED to FloorsClimbedRecord::class,
            // Its permission (read menstruation) also covers the flow records.
            DataType.PERIOD to MenstruationPeriodRecord::class,
        )

        /**
         * Whether this phone's Health Connect has the type: mindfulness only where it has the feature (Android 15 and
         * later, with a recent Health Connect). A type it doesn't have isn't asked for, and reads as "no data".
         */
        fun has(client: HealthConnectClient, type: DataType): Boolean =
            type != DataType.MINDFULNESS ||
                client.features.getFeatureStatus(HealthConnectFeatures.FEATURE_MINDFULNESS_SESSION) == HealthConnectFeatures.FEATURE_STATUS_AVAILABLE

        /** The permissions for these types only: the app never asks for data the habits don't use, or the phone doesn't have. */
        fun permissionsFor(client: HealthConnectClient, types: Collection<DataType>): Set<String> =
            types.filter { has(client, it) }.mapNotNull { RECORDS[it] }.map { HealthPermission.getReadPermission(it) }.toSet()

        /** The read permission of one type. */
        fun permissionFor(type: DataType): String? = RECORDS[type]?.let { HealthPermission.getReadPermission(it) }

        const val BACKGROUND_PERMISSION = HealthPermission.PERMISSION_READ_HEALTH_DATA_IN_BACKGROUND
        private const val HEVY_PACKAGE = "com.hevy"
    }

    /** Whether this phone's Health Connect lets the app read while it isn't open. */
    fun backgroundReadAvailable(): Boolean =
        client.features.getFeatureStatus(HealthConnectFeatures.FEATURE_READ_HEALTH_DATA_IN_BACKGROUND) ==
            HealthConnectFeatures.FEATURE_STATUS_AVAILABLE

    /** The types' data for each date from [from] to [to]: the log's days (duplicate workouts removed) and the files' days. */
    suspend fun read(types: Collection<DataType>, from: LocalDate, to: LocalDate, zone: ZoneId, language: FileLanguage = FileLanguage.PT): HealthData {
        val dates = generateSequence(from) { it.plusDays(1) }.takeWhile { it <= to }.toList()
        val dayStart = { d: LocalDate -> d.atStartOfDay(zone).toInstant() }

        // Steps: Health Connect's per-day total, which already counts phone and watch steps once.
        // Summing the individual records would count them twice. A day with 0 steps has no steps data.
        val steps = if (DataType.STEPS in types) perDay(StepsRecord.COUNT_TOTAL, from, to).filterValues { it > 0 } else emptyMap()

        val workouts = if (DataType.EXERCISE in types) {
            // Workouts: a day either side, so sessions recorded in another offset are not missed.
            val sessions = readAll(ExerciseSessionRecord::class, dayStart(from.minusDays(1)), dayStart(to.plusDays(2)))
            dedupe(sessions.map { it.toWorkout(zone, language) }.filter { it.day in from..to }).groupBy { it.day }
        } else {
            emptyMap()
        }
        val log = dates.map { DayLog(it, steps[it], workouts[it].orEmpty()) }

        val data = types.filter { !it.inLog }.associateWith { type ->
            val values: Map<LocalDate, Map<String, Double>> = when (type) {
                DataType.SLEEP -> {
                    // From the day before the first, so the first day's night is whole.
                    val sessions = readAll(SleepSessionRecord::class, dayStart(from.minusDays(1)), dayStart(to.plusDays(1)))
                    sleepByDay(sessions.map { it.startTime to it.endTime }, zone).mapValues { mapOf("duration" to it.value) }
                }
                DataType.HYDRATION -> perDay(HydrationRecord.VOLUME_TOTAL, from, to).mapValues { mapOf("total" to it.value.inLiters) }
                DataType.DISTANCE -> perDay(DistanceRecord.DISTANCE_TOTAL, from, to).mapValues { mapOf("total" to it.value.inKilometers) }
                DataType.ACTIVE_CALORIES ->
                    perDay(ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL, from, to).mapValues { mapOf("total" to it.value.inKilocalories) }
                DataType.WEIGHT ->
                    lastAndAverage(readAll(WeightRecord::class, dayStart(from), dayStart(to.plusDays(1))).map { it.time to it.weight.inKilograms }, zone)
                DataType.RESTING_HEART_RATE ->
                    lastAndAverage(readAll(RestingHeartRateRecord::class, dayStart(from), dayStart(to.plusDays(1))).map { it.time to it.beatsPerMinute.toDouble() }, zone)
                DataType.MINDFULNESS ->
                    if (!has(client, type)) emptyMap()
                    else perDay(MindfulnessSessionRecord.MINDFULNESS_DURATION_TOTAL, from, to).mapValues { mapOf("total" to it.value.toMinutes().toDouble()) }
                DataType.FLOORS_CLIMBED -> perDay(FloorsClimbedRecord.FLOORS_CLIMBED_TOTAL, from, to).mapValues { mapOf("total" to it.value) }
                DataType.HEART_RATE_VARIABILITY ->
                    lastAndAverage(readAll(HeartRateVariabilityRmssdRecord::class, dayStart(from), dayStart(to.plusDays(1))).map { it.time to it.heartRateVariabilityMillis }, zone)
                DataType.BODY_FAT ->
                    lastAndAverage(readAll(BodyFatRecord::class, dayStart(from), dayStart(to.plusDays(1))).map { it.time to it.percentage.value }, zone)
                DataType.PERIOD -> {
                    // From well before the first day, so a period that started earlier is whole.
                    val periods = readAll(MenstruationPeriodRecord::class, dayStart(from.minusDays(15)), dayStart(to.plusDays(1)))
                    val flows = readAll(MenstruationFlowRecord::class, dayStart(from), dayStart(to.plusDays(1)))
                    periodByDay(periods.map { it.startTime to it.endTime }, flows.map { it.time to it.flow }, zone)
                }
                DataType.STEPS, DataType.EXERCISE -> emptyMap()
            }
            // A day without readings is "no data" (null), never 0.
            dates.map { DataDay(it, values[it]) }
        }
        return HealthData(log, data)
    }

    /** A metric's per-day value, by local date; days without data are missing. */
    private suspend fun <T : Any> perDay(metric: AggregateMetric<T>, from: LocalDate, to: LocalDate): Map<LocalDate, T> =
        client.aggregateGroupByPeriod(
            AggregateGroupByPeriodRequest(
                metrics = setOf(metric),
                timeRangeFilter = TimeRangeFilter.between(from.atStartOfDay(), to.plusDays(1).atStartOfDay()),
                timeRangeSlicer = Period.ofDays(1),
            ),
        ).mapNotNull { r -> r.result[metric]?.let { r.startTime.toLocalDate() to it } }.toMap()

    /** Every record of a type in a time range, page by page. */
    private suspend fun <T : Record> readAll(type: KClass<T>, start: Instant, end: Instant): List<T> {
        val out = mutableListOf<T>()
        var pageToken: String? = null
        do {
            val response = client.readRecords(ReadRecordsRequest(recordType = type, timeRangeFilter = TimeRangeFilter.between(start, end), pageToken = pageToken))
            out += response.records
            pageToken = response.pageToken
        } while (pageToken != null)
        return out
    }

    private fun ExerciseSessionRecord.toWorkout(zone: ZoneId, language: FileLanguage): Workout {
        val pkg = metadata.dataOrigin.packageName
        return Workout(
            start = startTime,
            end = endTime,
            offset = startZoneOffset ?: zone.rules.getOffset(startTime),
            name = title?.takeIf { it.isNotBlank() } ?: exerciseName(exerciseType, language),
            source = appName(pkg),
            fromHevy = pkg == HEVY_PACKAGE || appName(pkg).equals("Hevy", ignoreCase = true),
        )
    }

    /** The name of the app that wrote the data, e.g. "Samsung Health". */
    private fun appName(pkg: String): String = try {
        val pm = context.packageManager
        pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString()
    } catch (e: PackageManager.NameNotFoundException) {
        pkg
    }
}

/** Names for common exercise types, in the language the files are written in (Portuguese, English). */
fun exerciseName(type: Int, language: FileLanguage = FileLanguage.PT): String {
    val (pt, en) = when (type) {
        ExerciseSessionRecord.EXERCISE_TYPE_WALKING -> "Caminhada" to "Walking"
        ExerciseSessionRecord.EXERCISE_TYPE_RUNNING, ExerciseSessionRecord.EXERCISE_TYPE_RUNNING_TREADMILL -> "Corrida" to "Running"
        ExerciseSessionRecord.EXERCISE_TYPE_HIKING -> "Caminhada na natureza" to "Hiking"
        ExerciseSessionRecord.EXERCISE_TYPE_BIKING, ExerciseSessionRecord.EXERCISE_TYPE_BIKING_STATIONARY -> "Ciclismo" to "Cycling"
        ExerciseSessionRecord.EXERCISE_TYPE_STRENGTH_TRAINING -> "Treino de força" to "Strength training"
        ExerciseSessionRecord.EXERCISE_TYPE_WEIGHTLIFTING -> "Musculação" to "Weightlifting"
        ExerciseSessionRecord.EXERCISE_TYPE_CALISTHENICS -> "Calistenia" to "Calisthenics"
        ExerciseSessionRecord.EXERCISE_TYPE_HIGH_INTENSITY_INTERVAL_TRAINING -> "HIIT" to "HIIT"
        ExerciseSessionRecord.EXERCISE_TYPE_YOGA -> "Ioga" to "Yoga"
        ExerciseSessionRecord.EXERCISE_TYPE_PILATES -> "Pilates" to "Pilates"
        ExerciseSessionRecord.EXERCISE_TYPE_STRETCHING -> "Alongamentos" to "Stretching"
        ExerciseSessionRecord.EXERCISE_TYPE_SWIMMING_POOL, ExerciseSessionRecord.EXERCISE_TYPE_SWIMMING_OPEN_WATER -> "Natação" to "Swimming"
        ExerciseSessionRecord.EXERCISE_TYPE_ELLIPTICAL -> "Elíptica" to "Elliptical"
        ExerciseSessionRecord.EXERCISE_TYPE_ROWING_MACHINE, ExerciseSessionRecord.EXERCISE_TYPE_ROWING -> "Remo" to "Rowing"
        ExerciseSessionRecord.EXERCISE_TYPE_STAIR_CLIMBING, ExerciseSessionRecord.EXERCISE_TYPE_STAIR_CLIMBING_MACHINE -> "Escadas" to "Stairs"
        ExerciseSessionRecord.EXERCISE_TYPE_DANCING -> "Dança" to "Dancing"
        else -> "Treino" to "Workout"
    }
    return if (language == FileLanguage.EN) en else pt
}
