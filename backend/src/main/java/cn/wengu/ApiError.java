package cn.wengu;

import java.util.Map;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

class ApiError extends RuntimeException {

    final int status;

    ApiError(int status, String code) {
        super(code);
        this.status = status;
    }

    static void require(boolean valid) {
        if (!valid) throw new ApiError(400, "invalid");
    }

    static ApiError missing() {
        return new ApiError(404, "missing");
    }

    static ApiError stale() {
        return new ApiError(409, "stale");
    }
}

@RestControllerAdvice
class Errors {

    @ExceptionHandler(ApiError.class)
    ResponseEntity<?> error(ApiError error) {
        return ResponseEntity.status(error.status).body(Map.of("code", error.getMessage()));
    }

    @ExceptionHandler({
        MethodArgumentNotValidException.class,
        MethodArgumentTypeMismatchException.class,
        HttpMessageNotReadableException.class,
        IllegalArgumentException.class,
    })
    ResponseEntity<?> invalid() {
        return error(new ApiError(400, "invalid"));
    }

    @ExceptionHandler(DuplicateKeyException.class)
    ResponseEntity<?> duplicate() {
        return error(new ApiError(409, "exists"));
    }
}
