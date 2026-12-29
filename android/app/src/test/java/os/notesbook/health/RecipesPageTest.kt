// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import org.junit.Assert.assertEquals
import org.junit.Test
import os.notesbook.health.log.Recipe

class RecipesPageTest {
    private fun recipe(dish: String, time: String) = Recipe("Recipes/Porridge.md", "", dish, time, null, null, "")

    @Test fun aRecipeSaysItsDishAndHowLongItTakes() {
        assertEquals("breakfast · 10 min", recipe("breakfast", "10 min").about)
        assertEquals("10 min", recipe("", "10 min").about)
        assertEquals("", recipe("", "").about)
    }
}
