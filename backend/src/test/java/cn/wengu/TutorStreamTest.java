package cn.wengu;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.client.RestClient;

class TutorStreamTest {
    private final ObjectMapper json = new ObjectMapper();
    private final NoteStore store = mock(NoteStore.class);
    private final JdbcTemplate db = mock(JdbcTemplate.class);

    private String request(String key, boolean interrupted) throws Exception {
        var builder = RestClient.builder();
        var upstream = MockRestServiceServer.bindTo(builder).build();
        var ai = new DeepSeekClient(key, "test", json, builder.build());
        var mvc = MockMvcBuilders.standaloneSetup(new TutorController(store, ai, db, json, new Throttle()))
            .setControllerAdvice(new Errors()).build();
        var note = json.createObjectNode().put("id", "q").put("version", 2)
            .put("questionText", "2x+8=20").put("wrongAnswerText", "").put("originalImageUrl", "");
        when(store.get("demo", "q")).thenReturn(note);
        when(db.queryForObject(anyString(), eq(Boolean.class), eq("demo"))).thenReturn(true);
        if (ai.enabled()) {
            StringBuilder wire = new StringBuilder();
            for (String part : List.of("{\"content\":\"先减", "去八。\"}")) {
                wire.append("data: ").append(json.writeValueAsString(Map.of(
                    "choices", List.of(Map.of("delta", Map.of("content", part)))
                ))).append("\n\n");
            }
            if (!interrupted) wire.append("data: [DONE]\n\n");
            upstream.expect(requestTo(DeepSeekClient.ENDPOINT))
                .andRespond(withSuccess(wire.toString(), MediaType.TEXT_EVENT_STREAM));
        }
        var response = mvc.perform(post("/api/tutor/q/chat").requestAttr("student", "demo")
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"version\":2,\"message\":\"为什么\",\"stream\":true}"))
            .andExpect(status().isOk()).andReturn().getResponse();
        upstream.verify();
        return response.getContentAsString(java.nio.charset.StandardCharsets.UTF_8);
    }

    @Test
    void streamsOnlyTextThenSavesOnce() throws Exception {
        String[] lines = request("test-only", false).split("\n");
        assertEquals(3, lines.length);
        assertEquals("先减", json.readTree(lines[0]).path("delta").asText());
        assertEquals("去八。", json.readTree(lines[1]).path("delta").asText());
        assertEquals("先减去八。", json.readTree(lines[2]).path("done").path("content").asText());
        verify(store).append(eq("demo"), eq("q"), eq(2), eq("为什么"), any());
    }

    @Test
    void interruptionDoesNotSaveOrSendDone() throws Exception {
        String stream = request("test-only", true);
        assertTrue(stream.contains("\"error\":\"aiError\""));
        assertFalse(stream.contains("\"done\""));
        verify(store, never()).append(anyString(), anyString(), anyInt(), anyString(), any());
    }

    @Test
    void localEquationReplyIsCompatible() throws Exception {
        var reply = json.readTree(request("", false));
        assertEquals("assistant", reply.path("role").asText());
        assertTrue(reply.path("content").asText().contains("等式"));
    }
}
