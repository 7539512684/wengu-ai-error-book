package cn.wengu;

import static org.junit.jupiter.api.Assertions.*;
import static cn.wengu.TopicSuggestions.*;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import org.junit.jupiter.api.Test;

class TopicSuggestionsTest {
    private final ObjectMapper json = new ObjectMapper();

    @Test
    void reuseAnExistingTopicAndSkipAnUnsupportedGuess() {
        var sample = new Question("a",1,"不放回抽样",List.of(),"");
        assertEquals("概率与统计",local("数学",sample,List.of("概率与统计"),false).folder());
        var java = new Question("b",1,"实现一个泛型方法",List.of(),"");
        assertEquals("泛型",local("JAVA",java,List.of("泛型"),false).folder());
        assertTrue(local("JAVA",java,List.of(),false).folder().isBlank());
    }

    @Test
    void validateAndReorderModelSuggestions() throws Exception {
        var response = json.readTree("""
            {"items":[
              {"index":1,"folder":"函数","reason":"求顶点"},
              {"index":0,"folder":"数列","reason":"求公差"}
            ]}
            """);
        assertEquals("数列",decode(response,2,List.of()).get(0).folder());
        assertThrows(ApiError.class, () -> decode(response,3,List.of()));
        var item = (com.fasterxml.jackson.databind.node.ObjectNode)response.at("/items/0");
        item.put("index",0);
        assertThrows(ApiError.class, () -> decode(response,2,List.of()));
        item.put("index",20);
        assertThrows(ApiError.class, () -> decode(response,2,List.of()));
        item.put("index",1).put("folder","未分类");
        assertThrows(ApiError.class, () -> decode(response,2,List.of()));
    }
}
