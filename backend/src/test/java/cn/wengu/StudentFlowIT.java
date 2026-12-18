package cn.wengu;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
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

    // A separate mock client for each case keeps registration quotas local to the scenario.
    private static final java.util.concurrent.atomic.AtomicInteger clients = new java.util.concurrent.atomic.AtomicInteger();
    private final String client = "192.0.2." + clients.incrementAndGet();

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
        request.with(r -> { r.setRemoteAddr(client); return r; });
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

    @Autowired
    LibraryCatalog catalog;

    @Autowired
    org.springframework.jdbc.core.JdbcTemplate jdbc;

    @MockitoSpyBean
    DoubaoClient ark;

    @Test
    void doubaoRequiresConsentAndSendsOnlyTopicContext() throws Exception {
        var me = register();
        var form = json.createObjectNode().put("subject","数学").put("questionText","两次摸球")
            .put("answerText","原始答案").put("userNotes","私人笔记").put("folder","");
        form.putArray("knowledgePoints").add("不放回抽样");
        var note = ok("POST","/notes",me,form);
        var book = ok("GET","/notes",me,null).at("/overview/subjects/0");
        String path = "/library/"+book.get("id").asText()+"/suggest";
        var body = json.createObjectNode().put("revision",book.path("revision").asInt())
            .put("scope","unfiled").put("remote",true);
        org.mockito.Mockito.doReturn(true).when(ark).enabled();
        var reply = json.createObjectNode();
        reply.putArray("items").addObject().put("index",0).put("folder","概率").put("reason","不放回抽样");
        org.mockito.Mockito.doReturn(reply).when(ark).ask(org.mockito.Mockito.eq("organize"),
            org.mockito.Mockito.eq(false),org.mockito.Mockito.any(ObjectNode.class),org.mockito.Mockito.eq(""));
        call("POST",path,me,body).andExpect(status().isForbidden());
        jdbc.update("UPDATE students SET ai_consent=1 WHERE id=?",me.getAttribute("id"));
        var result = ok("POST",path,me,body);
        assertEquals("doubao",result.path("provider").asText());
        assertEquals("概率",result.at("/items/0/folder").asText());
        assertEquals(note.get("id"),result.at("/items/0/id"));
        var input = org.mockito.ArgumentCaptor.forClass(ObjectNode.class);
        org.mockito.Mockito.verify(ark).ask(org.mockito.Mockito.eq("organize"),
            org.mockito.Mockito.eq(false),input.capture(),org.mockito.Mockito.eq(""));
        assertEquals(json.readTree("""
            {"subject":"数学","folders":[],"questions":[
                {"index":0,"question":"两次摸球","tags":["不放回抽样"],"current":""}
            ]}
            """),input.getValue());
        assertEquals(note,ok("GET","/notes/"+note.get("id").asText(),me,null));
    }

    private ObjectNode action(JsonNode item, String action) {
        return json.createObjectNode().put("action",action).put("revision",item.get("revision").asInt());
    }

    @Test
    void organizeScopesExcludeManualNotesAndUndoKeepsReusedFolders() throws Exception {
        var me = register();
        var other = register();
        var form = json.createObjectNode().put("subject","数学").put("questionText","求二次函数顶点")
            .put("answerText","原始答案").put("userNotes","个人笔记");
        form.putArray("knowledgePoints").add("顶点式");
        var auto = ok("POST","/notes",me,form);
        var manual = ok("POST","/notes",me,form.put("folder","复习专题"));
        var empty = ok("POST","/notes",me,form.put("folder",""));
        var list = ok("GET","/notes?subject=数学&sections=1",me,null);
        assertEquals(1,list.path("automaticCount").asInt());
        var book = list.at("/overview/subjects/0");
        String path = "/library/"+book.get("id").asText();
        var body = json.createObjectNode().put("revision",book.path("revision").asInt()).put("scope","automatic");
        call("POST",path+"/suggest",other,body).andExpect(status().isNotFound());
        var plan = ok("POST",path+"/suggest",me,body);
        assertEquals("local",plan.get("provider").asText());
        assertEquals(1,plan.get("items").size());
        assertEquals(auto.get("id"),plan.at("/items/0/id"));
        assertEquals("函数",plan.at("/items/0/folder").asText());
        var unfiled = ok("POST",path+"/suggest",me,body.put("scope","unfiled"));
        assertEquals(1,unfiled.get("items").size());
        assertEquals(empty.get("id"),unfiled.at("/items/0/id"));
        call("POST",path+"/suggest",me,body.put("remote",true)).andExpect(status().isServiceUnavailable());
        assertEquals(auto,ok("GET","/notes/"+auto.get("id").asText(),me,null));
        var confirm = json.createObjectNode().put("revision",book.path("revision").asInt());
        var moves = confirm.putArray("moves");
        moves.add(((ObjectNode)plan.at("/items/0")).put("to","函数"));
        moves.add(((ObjectNode)unfiled.at("/items/0")).put("to","函数"));
        var batch = (ObjectNode)ok("POST",path+"/organize",me,confirm);
        assertEquals(2,ok("GET","/notes?subject=数学&folder=函数",me,null).get("total").asInt());
        var reused = ok("POST","/notes",me,form.put("folder","函数"));
        ok("POST","/library/undo",me,batch);
        var restored = ok("GET","/notes/"+auto.get("id").asText(),me,null);
        assertFalse(restored.hasNonNull("folder"));
        for (String key : List.of("answerText","questionText","knowledgePoints","userNotes"))
            assertEquals(auto.get(key),restored.get(key));
        assertEquals("",ok("GET","/notes/"+empty.get("id").asText(),me,null).get("folder").asText());
        assertEquals(reused,ok("GET","/notes/"+reused.get("id").asText(),me,null));
        assertTrue(ok("GET","/notes?subject=数学&sections=1",me,null).get("folders").toString().contains("函数"));
        confirm.putArray("moves").addObject().put("id",manual.get("id").asText())
            .put("version",manual.get("version").asInt()).put("from","复习专题").put("to","新的建议");
        call("POST",path+"/organize",me,confirm).andExpect(status().isConflict());
        assertEquals(manual,ok("GET","/notes/"+manual.get("id").asText(),me,null));
    }

    @Test
    void upgradeRebuildsOnlyMissingMetadataAndKeepsManualMembership() throws Exception {
        var me = register();
        var form = json.createObjectNode().put("subject","数学").put("questionText","习题");
        form.putArray("knowledgePoints").add("函数").add("斜率");
        var a = ok("POST", "/notes", me, form);
        var b = ok("POST", "/notes", me, form.put("folder","专题"));
        ok("POST","/notes/sections",me,json.createObjectNode().put("subject","数学").put("name","空分类"));
        String path = "/notes?subject=数学&sections=1";
        var uid = jdbc.queryForObject("SELECT student_id FROM notes WHERE id=?", String.class, a.get("id").asText());
        jdbc.update("DELETE FROM library_nodes WHERE student_id=?",uid);
        catalog.run(null);
        var first = ok("GET",path,me,null);
        assertEquals(4,first.get("folders").size());
        assertEquals(1,first.at("/overview/subjects").size());
        catalog.run(null);
        assertEquals(first.get("folders"),ok("GET",path,me,null).get("folders"));
        assertEquals(a,ok("GET","/notes/"+a.get("id").asText(),me,null));
        assertEquals(b,ok("GET","/notes/"+b.get("id").asText(),me,null));
        assertEquals(1,ok("GET",path+"&folder=专题",me,null).get("total").asInt());
    }

    @Test
    void renameTransferAndExportDoNotLoseQuestionsOrTags() throws Exception {
        var me = register();
        var other = register();
        var form = json.createObjectNode().put("subject","数学").put("questionText","复习题").put("folder","自定义");
        form.putArray("knowledgePoints").add("原知识点");
        var note = ok("POST","/notes",me,form);
        ok("POST","/notes/sections",me,json.createObjectNode().put("subject","物理"));
        var all = ok("GET","/notes?subject=数学&sections=1",me,null);
        assertEquals(2,all.get("folders").size());
        var book = all.at("/overview/subjects/0");
        var target = all.at("/overview/subjects/1");
        String url = "/library/"+book.get("id").asText();
        var rename = action(book,"update").put("name","高数").put("tone",4).put("design","geo");
        call("POST",url,other,rename).andExpect(status().isNotFound());
        ok("POST",url,me,rename);
        call("POST",url,me,rename).andExpect(status().isConflict());
        var updated = ok("GET","/notes?subject=高数&sections=1",me,null);
        var changed = updated.at("/overview/subjects/0");
        assertEquals(book.get("id"),changed.get("id"));
        assertEquals("自定义",updated.at("/folders/0/name").asText());
        assertEquals(1,ok("GET","/backup?subject=高数",me,null).get("notes").size());
        assertEquals(0,ok("GET","/backup?subject=高数",other,null).get("notes").size());
        call("POST",url,me,action(changed,"remove")).andExpect(status().isBadRequest());
        ok("POST",url,me,action(changed,"remove").put("target",target.get("id").asText()));
        var saved = ok("GET","/notes/"+note.get("id").asText(),me,null);
        assertEquals("物理",saved.get("subject").asText());
        assertEquals("",saved.get("folder").asText());
        assertEquals(note.get("knowledgePoints"),saved.get("knowledgePoints"));
        assertEquals(note.get("questionText"),saved.get("questionText"));
        catalog.run(null);
        assertEquals(1,ok("GET","/notes",me,null).at("/overview/subjects").size());
    }

    @Test
    void movesArePrivateAndUndoFollowsRenamesButRejectsRevisions() throws Exception {
        var me = register();
        var other = register();
        var form = json.createObjectNode().put("subject","数学").put("questionText","解题");
        form.putArray("knowledgePoints").add("函数");
        var a = ok("POST","/notes",me,form);
        String url = "/notes/"+a.get("id").asText();
        var folders = ok("GET","/notes?subject=数学&sections=1",me,null).get("folders");
        var source = folders.get(0);
        var dest = folders.get(1);
        var move = action(dest,"move");
        String endpoint = "/library/"+dest.get("id").asText();
        move.putArray("notes").add(a);
        var batch = (ObjectNode)ok("POST",endpoint,me,move);
        call("POST","/library/undo",other,batch).andExpect(status().isConflict());
        ok("POST","/library/"+source.get("id").asText(),me,action(source,"update").put("name","专题"));
        ok("POST","/library/undo",me,batch);
        var restored = ok("GET",url,me,null);
        assertEquals("专题",restored.get("folder").asText());
        assertEquals(a.get("knowledgePoints"),restored.get("knowledgePoints"));
        call("POST","/library/undo",me,batch).andExpect(status().isConflict());
        move.putArray("notes").add(restored);
        batch = (ObjectNode)ok("POST",endpoint,me,move);
        var moved = ok("GET",url,me,null);
        ok("PUT",url,me,form.put("version",moved.get("version").asInt()).put("folder","手动"));
        call("POST","/library/undo",me,batch).andExpect(status().isConflict());
        assertEquals("手动",ok("GET",url,me,null).get("folder").asText());
    }

    @Test
    void booksClassifyWithoutChangingExistingNotes() throws Exception {
        var me = register();
        var other = register();
        var book = json.createObjectNode().put("subject", "编程").put("cloth", 2);
        ok("POST", "/notes/sections", me, book);
        call("POST", "/notes/sections", me, book).andExpect(status().isConflict());
        var chapter = book.deepCopy().put("name", "循环");
        ok("POST", "/notes/sections", me, chapter);
        String path = "/notes?subject=编程&sections=1";
        var empty = ok("GET", path, me, null);
        assertEquals(2, empty.at("/overview/subjects/0/cloth").asInt());
        assertEquals(0, empty.at("/total").asInt());
        assertEquals(0, ok("GET", path, other, null).at("/overview/subjects").size());
        var form = json.createObjectNode().put("subject", "编程").put("questionText", "i++");
        form.putArray("knowledgePoints").add("增量").add("循环");
        call("POST", "/notes", other, form).andExpect(status().isBadRequest());
        var original = ok("POST", "/notes", me, form);
        var id = original.get("id").asText();
        assertEquals(1, ok("GET", path + "&folder=增量", me, null).get("total").asInt());
        assertEquals(0, ok("GET", path + "&folder=循环", me, null).get("total").asInt());
        assertEquals(original, ok("GET", "/notes/" + id, me, null));
        var moved = ok("PUT", "/notes/" + id, me, form.put("folder","循环").put("version",original.get("version").asInt()));
        assertEquals(original.get("knowledgePoints"), moved.get("knowledgePoints"));
        ok("POST", "/notes", me, form.put("folder",""));
        assertEquals(1, ok("GET", path + "&unfiled=1", me, null).get("total").asInt());
        assertEquals(1, ok("POST", "/reviews?subject=编程&folder=循环", me, null).get("total").asInt());
        assertEquals(1, ok("GET", path + "&folder=循环", me, null).get("total").asInt());
        assertEquals(0, ok("GET", path + "&folder=循环", other, null).get("total").asInt());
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
}
