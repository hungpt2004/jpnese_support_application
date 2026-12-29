package com.example.it_jp_interview_server.ai.persistence;

import com.example.it_jp_interview_server.ai.domain.AiChatMessage;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AiChatMessageRepository extends JpaRepository<AiChatMessage, Long> {
    List<AiChatMessage> findAllByConversationIdOrderByCreatedAtAscIdAsc(Long conversationId);

    void deleteAllByConversationId(Long conversationId);

    void deleteAllByConversationIdAndIdGreaterThanEqual(Long conversationId, Long messageId);
}
