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

class DoubaoClientTest {

    private final ObjectMapper json = new ObjectMapper();
    private final RestClient.Builder builder = RestClient.builder();
    private final MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
    private final DoubaoClient client = new DoubaoClient("test-only", "unit-model", json, builder.build());

    @Test
    void visionTextAndFollowUp() throws Exception {
        String image = "data:image/png;base64,aGVsbG8=";
        for (String action : List.of("read", "solve", "chat")) {
            var input = json.createObjectNode().put("questionText", "3+2");
            if (action.equals("chat")) input.put("message", "验算一下");
            var expect = server
                .expect(requestTo(DoubaoClient.ENDPOINT))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header("Authorization", "Bearer test-only"))
                .andExpect(jsonPath("$.model").value("unit-model"))
                .andExpect(jsonPath("$.messages[0].role").value("system"));
            if (action.equals("read")) expect.andExpect(
                jsonPath("$.messages[1].content[1].image_url.url").value(image)
            );
            else expect.andExpect(jsonPath("$.messages[1].content").value(input.toString()));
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
    void invalidResponse() {
        server
            .expect(requestTo(DoubaoClient.ENDPOINT))
            .andRespond(withSuccess("{}", MediaType.APPLICATION_JSON));
        var e = assertThrows(ApiError.class, () -> client.ask("solve", false, json.createObjectNode(), ""));
        assertEquals("aiError", e.getMessage());
    }
}
