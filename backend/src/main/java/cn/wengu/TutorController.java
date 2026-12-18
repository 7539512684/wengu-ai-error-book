package cn.wengu;

import static cn.wengu.ApiError.require;
import static cn.wengu.NoteForm.field;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.*;
import java.util.function.Consumer;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/tutor")
class TutorController {

    private final NoteStore store;
    private final DoubaoClient ark;
    private final JdbcTemplate db;
    private final ObjectMapper mapper;
    private final Throttle throttle;

    TutorController(
        NoteStore store,
        DoubaoClient ark,
        JdbcTemplate db,
        ObjectMapper mapper,
        Throttle throttle
    ) {
        this.store = store;
        this.ark = ark;
        this.db = db;
        this.mapper = mapper;
        this.throttle = throttle;
    }

    private ObjectNode remote(String student, String action, boolean en, ObjectNode input, String image) {
        return remote(student, action, en, input, image, null);
    }

    private ObjectNode remote(
        String student, String action, boolean en, ObjectNode input, String image, Consumer<String> onText
    ) {
        if (!ark.enabled()) throw new ApiError(503, "unconfigured");
        if (
            !Boolean.TRUE.equals(
                db.queryForObject("SELECT ai_consent FROM students WHERE id=?", Boolean.class, student)
            )
        ) throw new ApiError(403, "consentNeeded");
        throttle.hit("ai" + student, 60);
        return ark.ask(action, en, input, image, onText);
    }

    @PostMapping("/read")
    Object read(@RequestAttribute String student, @RequestBody JsonNode body) {
        var image = NoteForm.image(body);
        require(!image.isEmpty());
        var result = remote(
            student,
            "read",
            body.path("lang").asText().equals("en"),
            mapper.createObjectNode(),
            image
        );
        String question = field(result, "questionText", 20000);
        if (question.isEmpty()) throw new ApiError(422, "ocrFailed");
        return Map.of("questionText", question, "wrongAnswerText", field(result, "wrongAnswerText", 20000));
    }

    @PostMapping("/solve")
    Object solve(@RequestAttribute String student, @RequestBody JsonNode body) {
        String question = field(body, "questionText", 20000),
            wrong = field(body, "wrongAnswerText", 20000);
        require(!question.isEmpty());
        boolean en = body.path("lang").asText().equals("en");
        String image = NoteForm.image(body);
        ObjectNode input = mapper
            .createObjectNode()
            .put("questionText", question)
            .put("wrongAnswerText", wrong);
        var result = ark.enabled()
            ? remote(student, "solve", en, input, image)
            : EquationSolver.solve(question, wrong, en, false);
        for (String key : List.of(
            "subject",
            "answerText",
            "analysis",
            "mistakeAnalysis",
            "errorType",
            "knowledgePoints"
        )) {
            if (result.hasNonNull(key)) input.set(key, result.get(key));
        }
        if (!NoteForm.ERRORS.contains(input.path("errorType").asText()) || wrong.isEmpty()) input.put(
            "errorType",
            "待确认"
        );
        if (wrong.isEmpty()) input.put("mistakeAnalysis", "");
        if (
            input.path("analysis").asText().isBlank() ||
            input.path("answerText").asText().isBlank() ||
            !NoteForm.SUBJECTS.contains(input.path("subject").asText())
        ) throw new ApiError(502, "aiError");
        // An explicit destination chosen before capture takes priority over the model suggestion.
        if (body.hasNonNull("subject") && !field(body,"subject",40).isBlank()) {
            input.put("subject",field(body,"subject",40));
            if(body.has("folder"))input.set("folder",body.get("folder"));
        }
        input.put("originalImageUrl", image);
        return store.create(student, input, true, !ark.enabled());
    }

    @PostMapping("/{id}/chat")
    Object chat(
        @RequestAttribute String student, @PathVariable String id, @RequestBody JsonNode body,
        HttpServletResponse response
    ) throws IOException {
        if (!body.path("stream").asBoolean() || !ark.enabled()) return answer(student, id, body, null);
        try {
            var reply = answer(student, id, body, text -> event(response, "delta", text));
            // Only a complete, persisted turn can expose an actionable suggestion.
            event(response, "done", reply);
        } catch (UncheckedIOException disconnected) {
            throw disconnected.getCause();
        } catch (RuntimeException error) {
            if (!response.isCommitted()) throw error;
            event(response, "error", error instanceof ApiError ? error.getMessage() : "aiError");
        }
        return null;
    }

    private void event(HttpServletResponse response, String type, Object value) {
        try {
            if (!response.isCommitted()) {
                response.setContentType("application/x-ndjson;charset=UTF-8");
                response.setHeader("X-Accel-Buffering", "no");
            }
            var out = response.getOutputStream();
            out.write(mapper.writeValueAsBytes(Map.of(type, value)));
            out.write('\n');
            out.flush();
        } catch (IOException error) {
            throw new UncheckedIOException(error);
        }
    }

    private ObjectNode answer(String student, String id, JsonNode body, Consumer<String> onText) {
        String message = field(body, "message", 4000);
        require(!message.isEmpty());
        boolean en = body.path("lang").asText().equals("en");
        var note = store.get(student, id);
        int version = body.path("version").asInt();
        if (note.path("version").asInt() != version) throw ApiError.stale();
        var reply = mapper.createObjectNode().put("baseVersion", version).put("role", "assistant");
        if (ark.enabled()) {
            ObjectNode input = mapper.createObjectNode();
            for (String key : List.of(
                "subject",
                "questionText",
                "wrongAnswerText",
                "answerText",
                "analysis",
                "mistakeAnalysis"
            ))
                input.set(key, note.get(key));
            var history = input.putArray("history");
            for (var turn : store.history(student, id, 12)) {
                String text = turn.get("content").asText();
                history
                    .addObject()
                    .put("role", turn.get("role").asText())
                    .put("content", text.substring(0, Math.min(4000, text.length())));
            }
            var result = remote(
                student,
                "chat",
                en,
                input.put("message", message),
                note.get("originalImageUrl").asText(),
                onText
            );
            String content = field(result, "content", 50000);
            if (content.isBlank()) throw new ApiError(502, "aiError");
            reply.put("content", content);
            var patch = mapper.createObjectNode();
            for (String key : List.of("analysis", "answerText", "mistakeAnalysis")) {
                String value = field(result.path("suggestion"), key, key.equals("answerText") ? 20000 : 50000);
                if (!value.isBlank()) patch.put(key, value);
            }
            if (!patch.isEmpty()) reply.set("suggestion", patch);
        } else {
            reply.setAll(EquationSolver.followUp(
                note.path("questionText").asText(),
                note.path("wrongAnswerText").asText(),
                message,
                en
            ));
        }
        store.append(student, id, version, message, reply);
        return reply;
    }
}
