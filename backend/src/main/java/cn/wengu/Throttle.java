package cn.wengu;

import java.util.HashMap;
import java.util.Map;
import org.springframework.stereotype.Component;

@Component
class Throttle {

    record Window(long end, int count) {}

    private final Map<String, Window> limits = new HashMap<>();

    synchronized void hit(String key, int max) {
        long now = System.currentTimeMillis();
        if (limits.size() >= 512) limits.values().removeIf(w -> w.end() <= now);
        Window w = limits.get(key);
        if (w == null || w.end() <= now) w = new Window(now + 15 * 60_000, 0);
        if (w.count() >= max) throw new ApiError(429, "limit");
        limits.put(key, new Window(w.end(), w.count() + 1));
    }

    synchronized void clear(String key) {
        limits.remove(key);
    }
}
