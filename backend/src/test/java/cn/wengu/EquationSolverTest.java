package cn.wengu;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

class EquationSolverTest {

    @Test
    void printAndSigns() {
        var linear = EquationSolver.solve("解 方 程：2x ＋ 8 ＝ 20。", "", false, false);
        assertEquals("x = 6", linear.path("answerText").asText());
        assertEquals("待确认", linear.path("errorType").asText());
        var result = EquationSolver.solve("x² − 5x + 6 = 0", "x=-2, x=-3", false, true);
        assertEquals("x = 2 或 x = 3", result.path("answerText").asText());
        assertEquals("概念理解", result.path("errorType").asText());
        assertTrue(result.path("analysis").asText().contains("(x − 2)(x − 3)"));
        assertEquals(
            "x = -2 or x = 2",
            EquationSolver.solve("x²=4", "", true, false).path("answerText").asText()
        );
        assertEquals("x = 3", EquationSolver.solve("x²-6x+9=0", "", false, false).path("answerText").asText());
    }

    @Test
    void guidedFollowUps() {
        String q = "解方程 $x^{2} − 5x + 6 = 0$。";
        var why = EquationSolver.followUp(q, "", "为什么这样做", false);
        assertTrue(why.path("content").asText().contains("配方"));
        assertFalse(why.has("suggestion"));
        var reason = EquationSolver.followUp(q, "x = −2, x = −3", "帮我分析错因", false);
        assertTrue(reason.at("/suggestion/mistakeAnalysis").asText().contains("正负号"));
        assertFalse(EquationSolver.followUp(q, "", "帮我分析错因", false).has("suggestion"));
        var similar = EquationSolver.followUp(q, "", "出一道类似题", false);
        assertTrue(similar.path("content").asText().contains("x² − 7x + 10 = 0"));
        assertFalse(similar.has("suggestion"));
        assertTrue(EquationSolver.followUp("3x+5=26", "", "Give me a similar question", true)
            .path("content").asText().contains("4x − 3 = 17"));
        var other = EquationSolver.followUp("$2x+8=20$", "", "换一种解法", false);
        assertTrue(other.at("/suggestion/analysis").asText().contains("先把等式"));
        assertEquals("x = 6", other.at("/suggestion/answerText").asText());
        var full = EquationSolver.followUp(
            "$2x+8=20$",
            "",
            "请解答这道题，给出正确答案和完整思路，方便我填入答案与解析。",
            false
        );
        assertTrue(full.at("/suggestion/analysis").asText().contains("未知数"));
        assertEquals("x = 6", full.at("/suggestion/answerText").asText());
        assertThrows(ApiError.class, () -> EquationSolver.followUp("地球", "", "为什么这样做", false));
    }

    @Test
    void unsupported() {
        for (String input : new String[] { "0x=5", "x²+x+4=0", "2x=1", "三角形内角和是多少？" })
            assertThrows(ApiError.class, () -> EquationSolver.solve(input, "", false, false));
    }

    @Test
    void formRules() throws Exception {
        var mapper = new ObjectMapper();
        var body = mapper.readTree(
            """
            {"subject":"数学","questionText":"一道题","knowledgePoints":[" 方程","方程"," "]}"""
        );
        assertEquals(1, NoteForm.parse(body).knowledgePoints().size());
        var invalid = mapper.createObjectNode().put("subject", "").put("questionText", "abc");
        assertThrows(ApiError.class, () -> NoteForm.parse(invalid));
        assertThrows(ApiError.class, () -> NoteForm.image(invalid.put("originalImageUrl", "invalid")));
    }
}
