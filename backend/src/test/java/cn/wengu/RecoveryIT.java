package cn.wengu;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest(
    properties = {
        "VOLCENGINE_API_KEY=",
        "SMTP_HOST=smtp.example.test",
        "MAIL_FROM=notes@example.test",
        "APP_URL=http://localhost:3116",
    }
)
@AutoConfigureMockMvc
@Transactional
class RecoveryIT {

    @Autowired
    MockMvc mvc;

    @Autowired
    ObjectMapper json;

    @MockitoBean
    JavaMailSender mail;

    private ResultActions auth(String action, Map<String, String> body) throws Exception {
        return mvc.perform(
            post("/api/auth/" + action)
                .header("X-Wengu", "1")
                .contentType("application/json")
                .content(json.writeValueAsBytes(body))
        );
    }

    @Test
    void resetEmailWorksOnceAndSignsOutOldSession() throws Exception {
        String email = UUID.randomUUID() + "@example.test";
        var original = Map.of("email", email, "name", "测试同学", "password", UUID.randomUUID().toString());
        auth("register", original).andExpect(status().isOk());
        var session = (MockHttpSession) auth("login", original)
            .andExpect(status().isOk())
            .andReturn()
            .getRequest()
            .getSession(false);
        auth("recovery", Map.of("email", email)).andExpect(status().isOk());
        var captured = ArgumentCaptor.forClass(SimpleMailMessage.class);
        verify(mail).send(captured.capture());
        var message = captured.getValue();
        assertArrayEquals(new String[] { email }, message.getTo());
        String prefix = "http://localhost:3116/#/reset?token=";
        assertTrue(message.getText().contains(prefix));
        String token = message.getText().split(java.util.regex.Pattern.quote(prefix))[1].strip();
        String updated = UUID.randomUUID().toString();
        var reset = Map.of("token", token, "password", updated);
        auth("reset", reset).andExpect(status().isOk());
        auth("reset", reset).andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("expired"));
        mvc.perform(get("/api/me").session(session)).andExpect(status().isUnauthorized());
        auth("login", Map.of("email", email, "password", updated)).andExpect(status().isOk());
    }
}
