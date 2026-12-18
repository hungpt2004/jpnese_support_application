package com.example.it_jp_interview_server;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication
@EnableScheduling
public class ItJpInterviewServerApplication {

    public static void main(String[] args) {
        SpringApplication.run(ItJpInterviewServerApplication.class, args);
    }

}
