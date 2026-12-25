package cn.wengu;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.*;
import static org.springframework.test.web.client.response.MockRestResponseCreators.*;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.http.*;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

class DeepSeekClientTest {

    private final ObjectMapper json = new ObjectMapper();
    private final RestClient.Builder builder = RestClient.builder();
    private final MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
    private final DeepSeekClient client = new DeepSeekClient("test-only", "unit-model", json, builder.build());

    @Test
    void visionTextAndFollowUp() throws Exception {
        String image = "data:image/png;base64,aGVsbG8=";
        for (String action : List.of("read", "solve", "chat", "organize", "similar", "grade")) {
            var input = json.createObjectNode().put("questionText", "3+2");
            if (action.equals("chat")) input.put("message", "验算一下");
            var expect = server
                .expect(requestTo(DeepSeekClient.ENDPOINT))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header("Authorization", "Bearer test-only"))
                .andExpect(jsonPath("$.model").value("unit-model"))
                .andExpect(jsonPath("$.messages[0].role").value("system"));
            if (action.equals("read")) {
                expect
                    .andExpect(jsonPath("$.messages[1].content[1].image_url.url").value(image))
                    .andExpect(jsonPath("$.thinking.type").value("disabled"))
                    .andExpect(jsonPath("$.response_format.type").value("json_object"))
                    .andExpect(jsonPath("$.reasoning_effort").doesNotExist());
            } else if (action.equals("solve")) {
                expect
                    .andExpect(jsonPath("$.messages[1].content").value(input.toString()))
                    .andExpect(jsonPath("$.thinking.type").value("enabled"))
                    .andExpect(jsonPath("$.reasoning_effort").value("low"))
                    .andExpect(jsonPath("$.response_format.type").value("json_object"));
            } else {
                expect
                    .andExpect(jsonPath("$.messages[1].content").value(input.toString()))
                    .andExpect(jsonPath("$.thinking").doesNotExist())
                    .andExpect(jsonPath("$.reasoning_effort").doesNotExist())
                    .andExpect(jsonPath("$.response_format").doesNotExist());
            }
            var payload = Map.of(
                "choices",
                List.of(Map.of("message", Map.of("content", "{\"answerText\":\"5\"}")))
            );
            expect.andRespond(withSuccess(json.writeValueAsString(payload), MediaType.APPLICATION_JSON));
            assertEquals(
                "5",
                client
                    .ask(action, false, input, action.equals("read") ? image : "")
                    .get("answerText")
                    .asText()
            );
            server.verify();
            server.reset();
        }
    }

    @Test
    void streamEmitsOnlyReplyAndHandlesSplitEscapes() throws Exception {
        String text = "先看 \"方程\"。\n再算 $\\frac{1}{2}$。";
        var payload = json.createObjectNode().put("content", text);
        payload.putObject("suggestion").put("analysis", "只在最终结果中出现");
        StringBuilder wire = new StringBuilder(": first\n\ndata: {\"choices\":[{\"delta\":{\"reasoning_content\":\"ignore\"}}]}\n\n");
        String answer = payload.toString().replace("方", "\\u65b9");
        for (String part : answer.split("")) {
            wire.append("data: ").append(json.writeValueAsString(Map.of(
                "choices", List.of(Map.of("delta", Map.of("content", part)))
            ))).append("\n\n");
        }
        wire.append("data: [DONE]\n\n");
        server.expect(requestTo(DeepSeekClient.ENDPOINT)).andExpect(jsonPath("$.stream").value(true))
            .andRespond(withSuccess(wire.toString(), MediaType.TEXT_EVENT_STREAM));
        var parts = new ArrayList<String>();
        var reply = client.ask("chat", false, json.createObjectNode(), "", parts::add);
        assertEquals(payload, reply);
        assertTrue(parts.size() > 2);
        assertEquals(text, String.join("", parts));
        server.verify();
    }

    @Test
    void interruptedStreamCannotBeSavedAsCompleted() {
        server.expect(requestTo(DeepSeekClient.ENDPOINT)).andRespond(withSuccess(
            "data: {\"choices\":[{\"delta\":{\"content\":\"{\\\"content\\\":\\\"test\\\"}\"}}]}\n\n",
            MediaType.TEXT_EVENT_STREAM));
        var e = assertThrows(ApiError.class, () ->
            client.ask("chat", false, json.createObjectNode(), "", s -> {}));
        assertEquals("aiError", e.getMessage());
    }

    @Test
    void invalidResponse() {
        server
            .expect(requestTo(DeepSeekClient.ENDPOINT))
            .andRespond(withSuccess("{}", MediaType.APPLICATION_JSON));
        var e = assertThrows(ApiError.class, () -> client.ask("solve", false, json.createObjectNode(), ""));
        assertEquals("aiError", e.getMessage());
    }
}
