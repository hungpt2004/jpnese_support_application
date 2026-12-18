package com.example.it_jp_interview_server.repository;

import com.example.it_jp_interview_server.model.AiChatMessage;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface AiChatMessageRepository extends JpaRepository<AiChatMessage, Long> {
    List<AiChatMessage> findAllByConversationIdOrderByCreatedAtAscIdAsc(Long conversationId);

    void deleteAllByConversationId(Long conversationId);

    void deleteAllByConversationIdAndIdGreaterThanEqual(Long conversationId, Long messageId);
}
