package cn.wengu;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.UUID;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.*;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest(properties = { "VOLCENGINE_API_KEY=", "SMTP_HOST=" })
@AutoConfigureMockMvc
@Transactional
class StudentFlowIT {

    @Autowired
    MockMvc mvc;

    @Autowired
    ObjectMapper json;

    private ResultActions call(
        String method,
        String url,
        MockHttpSession session,
        ObjectNode body
    ) throws Exception {
        var request = request(org.springframework.http.HttpMethod.valueOf(method), "/api" + url).header(
            "X-Wengu",
            "1"
        );
        if (session != null) request.session(session);
        if (body != null) request.contentType("application/json").content(json.writeValueAsBytes(body));
        return mvc.perform(request);
    }

    private JsonNode ok(String method, String url, MockHttpSession session, ObjectNode body) throws Exception {
        var result = call(method, url, session, body).andExpect(status().isOk()).andReturn();
        return json.readTree(result.getResponse().getContentAsByteArray());
    }

    private MockHttpSession register() throws Exception {
        var data = json
            .createObjectNode()
            .put("email", UUID.randomUUID() + "@example.test")
            .put("password", UUID.randomUUID().toString())
            .put("name", "测试同学");
        call("POST", "/auth/register", null, data).andExpect(status().isOk());
        return (MockHttpSession) call("POST", "/auth/login", null, data)
            .andExpect(status().isOk())
            .andReturn()
            .getRequest()
            .getSession(false);
    }

    @Test
    void browsingAndChoosingADifferentFirstQuestionPreservesUnfinishedWork() throws Exception {
        var me = register();
        var other = register();
        var input = json.createObjectNode().put("subject", "数学").put("answerText", "隐藏的答案")
            .put("errorType", "概念理解");
        input.putArray("knowledgePoints").add("概率");
        for (int i = 0; i < 12; i++) ok("POST", "/notes", me, input.put("questionText", "题目 " + i));
        String home = "/notes?limit=5&preview=review";
        String initial = ok("GET", home, me, null).at("/reviewPreview/noteId").asText();
        String list = "/notes?status=review&limit=6&first=" + initial;
        assertEquals(initial, ok("GET", list, me, null).at("/items/0/id").asText());
        var page = ok("GET", list + "&page=2", me, null);
        assertFalse(page.toString().contains("隐藏的答案"));
        assertEquals("", ok("GET", home, me, null).at("/reviewPreview/round").asText());
        String chosen = page.at("/items/5/id").asText();
        String start = "/reviews/today?first=";
        call("POST", start + chosen, other, null).andExpect(status().isConflict());
        var first = ok("POST", start + chosen, me, null);
        assertEquals(10, first.get("total").asInt());
        String round = "/reviews/" + first.get("id").asText();
        assertEquals(chosen, ok("GET", round, me, null).at("/current/id").asText());
        assertEquals(first, ok("POST", start + chosen, me, null));
        var separate = ok("POST", start + initial, me, null);
        assertEquals(1, separate.get("total").asInt());
        String single = "/reviews/" + separate.get("id").asText();
        assertEquals(initial, ok("GET", single, me, null).at("/current/id").asText());
        var grade = json.createObjectNode().put("noteId", initial).put("version", 1).put("rating", 2);
        ok("POST", single + "/grade", me, grade);
        call("POST", start + initial, me, null).andExpect(status().isConflict());
        var resumed = ok("POST", "/reviews/today", me, null);
        assertEquals(first.get("id"), resumed.get("id"));
        assertEquals(9, resumed.get("total").asInt()); // The separately mastered note is skipped.
        assertEquals(chosen, ok("GET", round, me, null).at("/current/id").asText());
    }

    @Test
    void overviewAndFiltersCoverTheWholeNotebook() throws Exception {
        var me = register();
        var other = register();
        var math = json.createObjectNode().put("subject", "数学").put("questionText", "第一题").put("errorType", "计算错误");
        var first = ok("POST", "/notes", me, math);
        ok("POST", "/notes", other, math);
        ok("POST", "/tutor/solve", me, json.createObjectNode().put("questionText", "2x+8=20"));
        ok("POST", "/notes", me, math.put("questionText", "第二题"));
        ok("POST", "/notes", me, math.put("subject", "物理").put("questionText", "第三题"));
        ok("PATCH", "/notes/" + first.path("id").asText(), me,
            json.createObjectNode().put("masteryLevel", 2).put("version", first.get("version").asInt()));
        var data = ok("GET", "/notes?limit=1&status=review&page=2", me, null);
        assertEquals(2, data.path("total").asInt());
        assertEquals(2, data.path("reviewTotal").asInt());
        assertEquals(1, data.path("items").size());
        assertEquals("计算错误", data.at("/items/0/errorType").asText());
        assertEquals(3, data.at("/overview/total").asInt());
        assertEquals(3, data.at("/overview/addedToday").asInt());
        assertEquals(1, data.at("/overview/mastered").asInt());
        assertEquals(2, data.at("/overview/subjects").size());
        assertEquals("数学", data.at("/overview/subjects/0/name").asText());
        assertEquals(2, data.at("/overview/subjects/0/count").asInt());
        var saved = ok("GET", "/notes?status=mastered&subject=数学&q=计算错误", me, null);
        assertEquals(1, saved.path("total").asInt());
        assertEquals(0, saved.path("reviewTotal").asInt());
        assertEquals(first.path("id"), saved.at("/items/0/id"));
        var oldest = ok("GET", "/notes?order=oldest&limit=1", me, null);
        var newest = ok("GET", "/notes?limit=1", me, null);
        assertEquals("第一题", oldest.at("/items/0/questionText").asText());
        assertEquals("第三题", newest.at("/items/0/questionText").asText());
        call("GET", "/notes?order=invalid", me, null).andExpect(status().isBadRequest());
        call("GET", "/notes?status=unknown", me, null).andExpect(status().isBadRequest());
    }

    @Test
    void draftConversationStatisticsAndIsolation() throws Exception {
        var me = register();
        var peer = register();
        var q = json.createObjectNode().put("questionText", "x²-5x+6=0").put("wrongAnswerText", "-2,-3");
        var draft = ok("POST", "/tutor/solve", me, q);
        String id = draft.get("id").asText(),
            path = "/notes/" + id;
        assertTrue(draft.path("draft").asBoolean());
        assertEquals(0, ok("GET", "/notes", me, null).path("total").asInt());
        assertEquals(1, ok("GET", "/notes", me, null).path("drafts").size());
        call("GET", path, peer, null).andExpect(status().isNotFound());
        var reply = ok(
            "POST",
            "/tutor/" + id + "/chat",
            me,
            json.createObjectNode().put("message", "换一种解法").put("version", 1)
        );
        var patch = json
            .createObjectNode()
            .put("analysis", reply.path("suggestion").path("analysis").asText())
            .put("version", 1);
        var changed = (ObjectNode) ok("PATCH", path, me, patch);
        assertTrue(changed.path("analysis").asText().contains("因式分解"));
        call("PATCH", path, me, patch).andExpect(status().isConflict());
        ok("PUT", path, me, changed);
        call("PUT", path, me, changed).andExpect(status().isConflict());
        assertEquals(2, ok("GET", path + "/messages", me, null).size());
        ok("PATCH", path, me, json.createObjectNode().put("version", 3).put("masteryLevel", 2));
        String day = java.time.LocalDate.now(NotesController.ZONE).toString();
        String stats = "/stats?from=" + day + "&to=" + day;
        assertEquals(1, ok("GET", stats, me, null).path("mastered").asInt());
        assertEquals(0, ok("GET", stats, peer, null).path("total").asInt());
        assertEquals(
            1,
            ok("GET", "/notes?subject=数学&cause=概念理解&tag=一元二次方程", me, null).path("total").asInt()
        );
        assertEquals(1, ok("GET", "/backup", me, null).path("notes").size());
        call("DELETE", path + "?version=4", me, null).andExpect(status().isOk());
        assertEquals(0, ok("GET", stats, me, null).path("total").asInt());
    }

    @Test
    void directEntryPreferencesAndLogout() throws Exception {
        var me = register();
        var input = json
            .createObjectNode()
            .put("questionText", "物理题")
            .put("subject", "物理")
            .put("errorType", "计算错误");
        var note = (ObjectNode) ok("POST", "/notes", me, input);
        assertFalse(note.path("draft").asBoolean());
        note.put("userNotes", "我的笔记");
        assertEquals(
            "我的笔记",
            ok("PUT", "/notes/" + note.get("id").asText(), me, note)
                .path("userNotes")
                .asText()
        );
        var profile = (ObjectNode) ok("GET", "/me", me, null);
        profile.put("theme", "dark").put("lang", "en");
        assertEquals("en", ok("PUT", "/me", me, profile).path("lang").asText());
        call("POST", "/auth/recovery", null, profile).andExpect(status().isServiceUnavailable());
        call("POST", "/auth/logout", me, null).andExpect(status().isOk());
        call("GET", "/notes", null, null).andExpect(status().isUnauthorized());
    }

    @Test
    void todayShowsTheNextQuestionWithoutStartingARoundOrReturningItsAnswer() throws Exception {
        var me = register();
        var peer = register();
        String home = "/notes?limit=5&preview=review";
        assertFalse(ok("GET", home, me, null).has("reviewPreview"));
        assertEquals(0, ok("POST", "/reviews/today", me, null).get("total").asInt());
        var input = json.createObjectNode().put("subject", "数学").put("answerText", "正确答案")
            .put("errorType", "概念理解");
        input.putArray("knowledgePoints").add("概率");
        for (int i = 1; i <= 11; i++) ok("POST", "/notes", me, input.put("questionText", "题目 " + i));
        var plan = ok("GET", home, me, null).path("reviewPreview");
        assertEquals(10, plan.path("total").asInt());
        assertEquals(0, plan.path("finished").asInt());
        assertEquals("", plan.get("round").asText());
        assertFalse(plan.toString().contains("正确答案"));
        assertEquals("概率", plan.at("/knowledgePoints/0").asText());
        assertFalse(ok("GET", "/notes", me, null).has("reviewPreview"));
        assertFalse(ok("GET", home, peer, null).has("reviewPreview"));
        assertEquals(plan, ok("GET", home, me, null).get("reviewPreview"));
        var started = ok("POST", "/reviews/today", me, null);
        assertEquals(started, ok("POST", "/reviews/today", me, null));
        String round = "/reviews/" + started.get("id").asText();
        var question = ok("GET", round, me, null).get("current");
        assertEquals(plan.get("noteId"), question.get("id"));
        var grade = json.createObjectNode().put("noteId", question.get("id").asText())
            .put("version", 1).put("rating", 2).put("answerText", "我的作答");
        var next = ok("POST", round + "/grade", me, grade);
        var resume = ok("GET", home, me, null).get("reviewPreview");
        assertEquals(1, resume.get("finished").asInt());
        assertEquals(next.at("/current/id"), resume.get("noteId"));
        assertEquals(started.get("id"), resume.get("round"));
        assertEquals(started, ok("POST", "/reviews/today", me, null));
        assertFalse(ok("GET", home, peer, null).has("reviewPreview"));
    }

    @Test
    void reviewRoundsArePrivateResumableAndIdempotent() throws Exception {
        var me = register();
        var other = register();
        var input = json.createObjectNode().put("subject", "数学").put("questionText", "第一题")
            .put("answerText", "正确答案").put("errorType", "计算错误");
        input.putArray("knowledgePoints").add("函数");
        ok("POST", "/notes", me, input);
        ok("POST", "/notes", me, input.put("questionText", "第二题"));
        ok("POST", "/notes", other, input);
        ok("POST", "/tutor/solve", me, json.createObjectNode().put("questionText", "2x+8=20"));
        var today = java.time.LocalDate.now(NotesController.ZONE);
        String range = "?from=" + today.minusDays(1) + "&to=" + today;
        var stats = ok("GET", "/stats" + range, me, null);
        assertEquals(2, stats.path("total").asInt());
        assertEquals("函数", stats.at("/focus/value").asText());
        assertEquals(2, stats.at("/focus/count").asInt());
        assertEquals(0, ok("POST", "/reviews?subject=物理", me, null).path("total").asInt());
        var started = ok("POST", "/reviews" + range + "&tag=函数", me, null);
        assertEquals(2, started.path("total").asInt());
        String round = "/reviews/" + started.path("id").asText();
        call("GET", round, other, null).andExpect(status().isNotFound());
        var progress = ok("GET", round, me, null);
        var current = progress.path("current");
        String id = current.path("id").asText();
        assertEquals(0, current.path("reviewCount").asInt());
        var grade = json.createObjectNode().put("noteId", id).put("version", 1)
            .put("rating", 1).put("answerText", "再试一次");
        call("POST", round + "/grade", other, grade).andExpect(status().isNotFound());
        call("POST", round + "/grade", me, grade.deepCopy().put("rating", 3)).andExpect(status().isBadRequest());
        call("POST", round + "/grade", me, grade.deepCopy().put("version", 3)).andExpect(status().isConflict());
        call("POST", round + "/grade", me, grade.deepCopy().put("noteId", progress.at("/items/1/noteId").asText()))
            .andExpect(status().isConflict());
        progress = ok("POST", round + "/grade", me, grade);
        assertEquals(progress, ok("GET", round, me, null));
        assertEquals(progress, ok("POST", round + "/grade", me, grade));
        call("POST", round + "/grade", me, grade.deepCopy().put("rating", 2)).andExpect(status().isConflict());
        assertEquals(1, ok("GET", "/stats" + range, me, null).at("/resume/finished").asInt());
        var saved = ok("GET", "/notes/" + id, me, null);
        assertEquals(1, saved.path("masteryLevel").asInt());
        assertEquals(1, saved.path("reviewCount").asInt());
        assertEquals("正确答案", saved.path("answerText").asText());
        String next = progress.at("/current/id").asText();
        var report = ok("POST", round + "/grade", me, grade.put("noteId", next).put("rating", 2));
        assertFalse(report.hasNonNull("current"));
        assertEquals("再试一次", report.at("/items/0/attempt").asText());
        stats = ok("GET", "/stats" + range, me, null);
        assertEquals(1, stats.path("mastered").asInt());
        assertEquals(1, stats.at("/focus/count").asInt());
        assertTrue(stats.get("resume").isEmpty());
        var retry = ok("POST", "/reviews?retry=" + started.get("id").asText(), me, null);
        assertEquals(1, retry.path("total").asInt());
        String path = "/reviews/" + retry.get("id").asText();
        assertEquals(id, ok("GET", path, me, null).at("/current/id").asText());
        ok("POST", path + "/grade", me, grade.put("noteId", id).put("version", 2).put("rating", 0));
        assertEquals(2, ok("GET", "/notes/" + id, me, null).get("reviewCount").asInt());
        ok("DELETE", "/notes/" + id + "?version=3", me, null);
        call("GET", path, me, null).andExpect(status().isNotFound());
        assertEquals(1, ok("GET", round, me, null).get("items").size());
    }

    @Test
    void anOpenQueueSkipsQuestionsMasteredElsewhere() throws Exception {
        var me = register();
        var note = ok("POST", "/notes", me, json.createObjectNode().put("subject", "英语").put("questionText", "A"));
        var queued = ok("POST", "/reviews", me, null);
        String path = "/reviews/" + queued.get("id").asText();
        ok("PATCH", "/notes/" + note.get("id").asText(), me,
            json.createObjectNode().put("version", 1).put("masteryLevel", 2));
        call("GET", path, me, null).andExpect(status().isNotFound());
        var today = java.time.LocalDate.now(NotesController.ZONE);
        var data = ok("GET", "/stats?from=" + today.minusDays(1) + "&to=" + today, me, null);
        assertTrue(data.path("resume").isEmpty());
        assertTrue(data.path("focus").isEmpty());
    }

    @Test
    void priorityRotatesUnseenQuestionsAndKeepsFilters() throws Exception {
        var me = register();
        for (int i = 0; i < 12; i++) {
            var input = json.createObjectNode().put("subject", "数学").put("questionText", "新题 " + i);
            ok("POST", "/notes", me, input);
        }
        var session = ok("POST", "/reviews?subject=数学&q=新题", me, null);
        assertEquals(10, session.get("total").asInt());
        var path = "/reviews/" + session.path("id").asText();
        var id = ok("GET", path, me, null).at("/current/id").asText();
        ok("POST", path + "/grade", me, json.createObjectNode().put("noteId", id).put("version", 1).put("rating", 0));
        var next = ok("POST", "/reviews", me, null);
        for (var item : ok("GET", "/reviews/" + next.get("id").asText(), me, null).get("items"))
            assertNotEquals(id, item.get("noteId").asText());
    }

    @Test
    void editorDraftBridgeCanBeCreatedAndDiscarded() throws Exception {
        var me = register();
        var body = json
            .createObjectNode()
            .put("subject", "\u6570\u5b66")
            .put("questionText", "AI draft check")
            .put("answerText", "candidate answer");
        var draft = ok("POST", "/notes/draft", me, body);
        assertTrue(draft.path("draft").asBoolean());
        assertEquals("candidate answer", draft.path("answerText").asText());
        assertEquals(0, ok("GET", "/notes", me, null).path("total").asInt());
        assertEquals(1, ok("GET", "/notes", me, null).path("drafts").size());
        ok("DELETE", "/notes/" + draft.get("id").asText() + "?version=1", me, null);
        assertEquals(0, ok("GET", "/notes", me, null).path("drafts").size());
    }
}
