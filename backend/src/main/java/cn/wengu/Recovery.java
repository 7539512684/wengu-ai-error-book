package cn.wengu;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.HexFormat;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/auth")
class Recovery {

    private final JdbcTemplate db;
    private final BCryptPasswordEncoder encoder;
    private final Throttle throttle;
    private final JavaMailSender mail;

    @Value("${spring.mail.host}")
    String host;

    @Value("${MAIL_FROM:}")
    String from;

    @Value("${APP_URL:http://localhost:3116}")
    String url;

    Recovery(JdbcTemplate db, BCryptPasswordEncoder encoder, Throttle throttle, JavaMailSender mail) {
        this.db = db;
        this.encoder = encoder;
        this.throttle = throttle;
        this.mail = mail;
    }

    private static String digest(String raw) {
        try {
            return HexFormat.of().formatHex(
                MessageDigest.getInstance("SHA-256").digest(raw.getBytes(StandardCharsets.UTF_8))
            );
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    record Request(@NotBlank @Email @Size(max = 254) String email) {}

    record Reset(
        @NotNull @Pattern(regexp = "[a-f0-9]{64}") String token,
        @NotBlank @Size(min = 8, max = 128) String password
    ) {}

    @PostMapping("/recovery")
    void request(@Valid @RequestBody Request body, HttpServletRequest req) {
        throttle.hit("recover" + req.getRemoteAddr(), 6);
        if (host.isBlank() || from.isBlank()) throw new ApiError(503, "mailFailed");
        String email = Accounts.email(body.email);
        var users = db.queryForList("SELECT id FROM students WHERE email=? AND enabled=1", String.class, email);
        if (users.isEmpty()) return;
        byte[] random = new byte[32];
        new SecureRandom().nextBytes(random);
        String raw = HexFormat.of().formatHex(random);
        String hash = digest(raw);
        long end = System.currentTimeMillis() + 900_000;
        db.update(
            """
            INSERT INTO password_resets(student_id,digest,expires_at)
            SELECT id,?,? FROM students WHERE id=? AND email=?
            ON DUPLICATE KEY UPDATE digest=?, expires_at=?
            """,
            hash,
            end,
            users.get(0),
            email,
            hash,
            end
        );
        var message = new SimpleMailMessage();
        message.setFrom(from);
        message.setTo(email);
        message.setSubject("温故错题本 · 重置密码");
        message.setText(
            "请在 15 分钟内打开链接重置密码。若非本人操作，请忽略此邮件。\n" + url + "/#/reset?token=" + raw
        );
        try {
            mail.send(message);
        } catch (RuntimeException e) {
            db.update("DELETE FROM password_resets WHERE digest=?", hash);
            throw new ApiError(503, "mailFailed");
        }
    }

    @PostMapping("/reset")
    @Transactional
    void reset(@Valid @RequestBody Reset body, HttpServletRequest req) {
        throttle.hit("reset" + req.getRemoteAddr(), 10);
        String hash = digest(body.token);
        var ids = db.queryForList(
            "SELECT student_id FROM password_resets WHERE digest=? AND expires_at>? FOR UPDATE",
            String.class,
            hash,
            System.currentTimeMillis()
        );
        if (ids.isEmpty()) throw new ApiError(400, "expired");
        db.update(
            "UPDATE students SET password_hash=?,auth_version=auth_version+1 WHERE id=?",
            Accounts.encode(encoder, body.password),
            ids.get(0)
        );
        db.update("DELETE FROM password_resets WHERE digest=?", hash);
    }
}
