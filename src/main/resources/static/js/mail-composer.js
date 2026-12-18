const mailState = {
  category: "invite",
  politeness: "polite"
};

const MAIL_SCENARIOS = {
  invite: [
    { id: "lunch", label: "Mời ăn trưa / uống cà phê cùng đồng nghiệp" },
    { id: "weekend", label: "Rủ bạn bè / đồng nghiệp đi chơi cuối tuần" },
    { id: "nomikai", label: "Mời tiệc chào mừng / chia tay / liên hoan (懇親会・歓送迎会)" }
  ],
  seasonal: [
    { id: "newyear", label: "Chúc mừng năm mới (新年のご挨拶)" },
    { id: "summer", label: "Thăm hỏi sức khỏe mùa hè (暑中・残暑見舞い)" },
    { id: "winter", label: "Thăm hỏi mùa đông / Cuối năm (年末・寒中見舞い)" },
    { id: "spring", label: "Chào đầu xuân / năm tài chính mới (春・新年度のご挨拶)" }
  ],
  "work-mail": [
    { id: "progress", label: "Báo cáo tiến độ công việc (進捗報告)" },
    { id: "request", label: "Nhờ hỗ trợ / review / xác nhận (ご依頼・ご確認)" },
    { id: "schedule", label: "Hẹn lịch họp / điều chỉnh thời gian (日程調整)" },
    { id: "apology", label: "Xin lỗi về sự cố / chậm trễ (お詫び)" },
    { id: "leave", label: "Xin nghỉ phép / đi làm muộn (休暇・遅刻のご連絡)" }
  ],
  "business-letter": [
    { id: "greeting-client", label: "Thư chào khách hàng / đối tác mới (新規取引のご挨拶)" },
    { id: "send-docs", label: "Thư gửi kèm tài liệu / báo giá (資料・お見積書送付)" },
    { id: "interview-thanks", label: "Thư cảm ơn sau phỏng vấn / nhận Offer (面接お礼・内定承諾)" },
    { id: "handover", label: "Thư thông báo chuyển công tác / bàn giao (異動・引き継ぎのご挨拶)" }
  ]
};

function bindMailComposerEvents() {
  $("#mail-category-grid")?.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-mail-cat]");
    if (!btn) return;
    mailState.category = btn.dataset.mailCat;
    document.querySelectorAll("[data-mail-cat]").forEach((el) => {
      el.classList.toggle("is-active", el === btn);
    });
    populateMailScenarios();
    generateTemplateMail();
  });

  $("#mail-politeness-group")?.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-mail-polite]");
    if (!btn) return;
    mailState.politeness = btn.dataset.mailPolite;
    document.querySelectorAll("[data-mail-polite]").forEach((el) => {
      el.classList.toggle("is-active", el === btn);
    });
    generateTemplateMail();
  });

  $("#mail-scenario")?.addEventListener("change", generateTemplateMail);
  $("#mail-template-btn")?.addEventListener("click", generateTemplateMail);
  $("#mail-composer-form")?.addEventListener("submit", generateMailWithAi);
  $("#mail-copy-subject")?.addEventListener("click", () => copyTextValue($("#mail-output-subject").value, "Đã sao chép tiêu đề mail."));
  $("#mail-copy-body")?.addEventListener("click", () => {
    const subject = $("#mail-output-subject").value.trim();
    const body = $("#mail-output-body").value.trim();
    const full = subject ? `件名：${subject}\n\n${body}` : body;
    copyTextValue(full, "Đã sao chép toàn bộ nội dung mail.");
  });
}

function initMailComposerView() {
  if (!$("#mail-scenario")?.options.length) {
    populateMailScenarios();
    if (state.name && !$("#mail-sender-name").value) {
      $("#mail-sender-name").value = state.name;
    }
    generateTemplateMail();
  }
}

function populateMailScenarios() {
  const select = $("#mail-scenario");
  if (!select) return;
  const items = MAIL_SCENARIOS[mailState.category] || [];
  select.innerHTML = items.map((item) => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.label)}</option>`).join("");
}

function copyTextValue(text, successMsg) {
  if (!text) return toast("Chưa có nội dung để sao chép.", "error");
  navigator.clipboard?.writeText(text)
    .then(() => toast(successMsg, "success"))
    .catch(() => toast("Không thể truy cập clipboard.", "error"));
}

function generateTemplateMail() {
  const scenario = $("#mail-scenario")?.value || "";
  const recipient = ($("#mail-recipient-name")?.value || "").trim() || "田中";
  const recipientOrg = ($("#mail-recipient-org")?.value || "").trim();
  const sender = ($("#mail-sender-name")?.value || "").trim() || state.name || "グエン";
  const senderOrg = ($("#mail-sender-org")?.value || "").trim();
  const schedule = ($("#mail-schedule")?.value || "").trim() || "今週の金曜日 19:00頃";
  const details = ($("#mail-details")?.value || "").trim();
  const polite = mailState.politeness;

  const rLine = polite === "casual"
    ? `${recipient}さん`
    : `${recipientOrg ? `${recipientOrg}\n` : ""}${recipient}様`;
  const opener = polite === "casual"
    ? `${recipient}さん、お疲れ様！${sender}です。`
    : polite === "keigo"
      ? `${rLine}\n\nいつも大変お世話になっております。\n${senderOrg ? `${senderOrg}の` : ""}${sender}でございます。`
      : `${rLine}\n\nお疲れ様です。${senderOrg ? `${senderOrg}の` : ""}${sender}です。`;
  const closer = polite === "casual"
    ? `お返事待ってるね！\n\n${sender}`
    : polite === "keigo"
      ? `お忙しいところ恐れ入りますが、何卒よろしくお願い申し上げます。\n\n━━━━━━━━━━━━━━━━━━\n${senderOrg ? `${senderOrg}\n` : ""}${sender}\n━━━━━━━━━━━━━━━━━━`
      : `引き続きよろしくお願いいたします。\n\n${sender}`;

  let subject = "";
  let body = "";
  let translation = "";
  let mannerTips = "";
  let phrases = [];

  if (mailState.category === "invite") {
    if (scenario === "lunch") {
      subject = polite === "casual" ? "今日のお昼、一緒にどう？" : "【お誘い】ランチのご相談";
      body = `${opener}\n\nもしお時間が合えば、${schedule}に一緒にランチでもいかがでしょうか。\n${details ? `${details}\n` : "近くに美味しいお店があるそうなので、ぜひご一緒できれば嬉しいです。\n"}\nご都合のよいタイミングを教えていただけますと幸いです。\n\n${closer}`;
      translation = `Chào ${recipient}, nếu tiện thời gian, cùng đi ăn trưa vào ${schedule} nhé? ${details || "Có quán ngon gần đây nên rất mong được đi cùng bạn."} Hãy cho mình biết thời gian phù hợp nhé.`;
    } else if (scenario === "weekend") {
      subject = polite === "casual" ? "今週末のお出かけのお誘い！" : "週末のお出かけにつきまして";
      body = `${opener}\n\n急なご連絡で恐縮ですが、${schedule}に遊びに行きませんか。\n${details ? `${details}\n` : "リフレッシュがてら、ゆっくり食事や観光ができたらと思っています。\n"}\nご予定いかがでしょうか。ご無理のない範囲でお返事ください。\n\n${closer}`;
      translation = `Xin lỗi vì nhắn hơi gấp, vào ${schedule} bạn có muốn đi chơi cùng không? ${details || "Mình muốn cùng đi ăn uống và thư giãn cuối tuần."} Nếu sắp xếp được thì nhắn lại mình nhé.`;
    } else {
      subject = "【ご案内】懇親会（お食事会）のお誘い";
      body = `${opener}\n\n日頃の感謝を込めまして、${schedule}にて懇親会を開催したく存じます。\n${details ? `${details}\n` : "プロジェクトの打ち上げも兼ねて、楽しく交流できればと思っております。\n"}\n出欠につきまして、お返事いただけますでしょうか。\n\n${closer}`;
      translation = `Nhân dịp này, mình xin trân trọng mời mọi người tham dự buổi tiệc giao lưu vào ${schedule}. Vui lòng phản hồi xác nhận tham dự giúp mình nhé.`;
    }
    mannerTips = "Khi mời người Nhật, luôn thêm câu 'ご無理のない範囲で' (nếu không bất tiện) hoặc 'もしご都合がよろしければ' (nếu tiện lịch) để đối phương dễ từ chối lịch sự.";
    phrases = [
      { ja: "ご都合がよろしければ", reading: "ごつごうがよろしければ", vi: "Nếu anh/chị tiện lịch" },
      { ja: "ご一緒できれば幸いです", reading: "ごいっしょできればさいわいです", vi: "Rất vui nếu được đi cùng" }
    ];
  } else if (mailState.category === "seasonal") {
    if (scenario === "newyear") {
      subject = "新年のご挨拶";
      body = `${rLine}\n\n謹んで新年のお慶びを申し上げます。\n旧年中は大変お世話になり、誠にありがとうございました。\n\n${details || "本年もより一層精進してまいりますので、変わらぬご指導ご鞭撻のほどお願い申し上げます。"}\n\n皆様のご健康とご多幸を心よりお祈り申し上げます。\n本年もどうぞよろしくお願いいたします。\n\n${sender}`;
      translation = "Kính chúc mừng năm mới! Cảm ơn anh/chị đã giúp đỡ rất nhiều trong năm qua. Năm nay tôi sẽ tiếp tục cố gắng hơn nữa, rất mong tiếp tục nhận được sự chỉ bảo và đồng hành.";
    } else if (scenario === "summer") {
      subject = "暑中お見舞い申し上げます";
      body = `${rLine}\n\n暑中お見舞い申し上げます。\n連日厳しい暑さが続いておりますが、お変わりなくお過ごしでしょうか。\n\n${details || "日頃のご厚情に深く感謝申し上げます。暑さ厳しき折、どうぞご自愛くださいませ。"}\n\n今後ともよろしくお願いいたします。\n\n${sender}`;
      translation = "Xin gửi lời hỏi thăm sức khỏe mùa hè. Thời tiết nắng nóng liên tục, không biết anh/chị vẫn khỏe chứ? Xin giữ gìn sức khỏe và mong tiếp tục được hợp tác.";
    } else if (scenario === "winter") {
      subject = "年末のご挨拶 / 寒中お見舞い";
      body = `${rLine}\n\n寒さ厳しき折、皆様におかれましてはますますご健勝のこととお慶び申し上げます。\n本年は大変お世話になり、心より御礼申し上げます。\n\n${details || "来年も引き続きどうぞよろしくお願い申し上げます。どうぞ良いお年をお迎えください。"}\n\n${sender}`;
      translation = "Trong tiết trời giá lạnh cuối năm, kính chúc anh/chị luôn mạnh khỏe. Cảm ơn vì sự hỗ trợ suốt năm qua, chúc anh/chị đón năm mới an khang.";
    } else {
      subject = "春・新年度のご挨拶";
      body = `${rLine}\n\n陽春の候、ますますご清栄のこととお慶び申し上げます。\n${details || "新しい年度を迎え、気持ちを新たに業務に取り組んでまいります。今後ともご指導のほどよろしくお願いいたします。"}\n\n${closer}`;
      translation = "Nhân dịp đầu xuân năm tài chính mới, kính chúc anh/chị nhiều sức khỏe và thành công. Tôi sẽ nỗ lực hết mình trong chặng đường mới.";
    }
    mannerTips = "Mail theo mùa ở Nhật tránh dùng các từ xui xẻo (忌み言葉) vào dịp Tết như '去年' (nên thay bằng '旧年'). Gửi 暑中見舞い từ khoảng 7/7 đến 7/8, sau đó dùng 残暑見舞い.";
    phrases = [
      { ja: "旧年中は大変お世話になりました", reading: "きゅうねんちゅうはたいへんおせわになりました", vi: "Năm qua đã được giúp đỡ rất nhiều" },
      { ja: "どうぞご自愛くださいませ", reading: "どうぞごじあいくださいませ", vi: "Xin hãy giữ gìn sức khỏe" }
    ];
  } else if (mailState.category === "work-mail") {
    if (scenario === "progress") {
      subject = "【ご報告】本日の作業進捗について";
      body = `${opener}\n\n現在担当しておりますタスクの進捗をご報告いたします。\n\n■ 進捗状況\n${details || "・予定通り実装および単体テストが完了いたしました。"}\n\n■ 今後の予定\n・${schedule}までに確認依頼をお送りする予定です。\n\n引き続きよろしくお願いいたします。\n\n${sender}`;
      translation = "Em xin báo cáo tiến độ công việc đang phụ trách. Các phần việc đang tiến triển đúng kế hoạch và sẽ gửi kiểm tra trước mốc thời gian đã hẹn.";
    } else if (scenario === "request") {
      subject = "【ご確認のお願い】資料・実装内容について";
      body = `${opener}\n\nお忙しいところ恐れ入りますが、下記につきましてご確認いただけますでしょうか。\n\n■ ご確認いただきたい点\n${details || "・仕様の認識に齟齬がないかご確認をお願いいたします。"}\n\n■ ご確認期限\n・${schedule}までにご確認いただけますと幸いです。\n\n${closer}`;
      translation = "Xin lỗi vì làm phiền lúc anh/chị bận, nhờ anh/chị kiểm tra giúp nội dung dưới đây trước thời hạn đã nêu.";
    } else if (scenario === "schedule") {
      subject = "【日程調整】お打ち合わせのお願い";
      body = `${opener}\n\n下記の件につきまして、一度お打ち合わせのお時間をいただけますでしょうか。\n\n■ 議題\n${details || "・今後の開発スケジュールおよび仕様の確認"}\n\n■ 候補日時\n・${schedule}\n\nご都合のよい日時をお知らせいただけますと幸いです。\n\n${closer}`;
      translation = "Em xin phép đặt lịch họp để trao đổi về lịch trình và xác nhận đặc tả. Xin cho em biết khung giờ thuận tiện của anh/chị.";
    } else if (scenario === "apology") {
      subject = "【お詫び】ご対応の遅延・不具合につきまして";
      body = `${opener}\n\nこの度は、こちらの不手際により多大なるご迷惑をおかけし、誠に申し訳ございません。\n\n■ 状況と原因\n${details || "・確認漏れにより、ご連絡が遅れてしまいました。"}\n\n■ 今後の対応\n・至急修正を進め、${schedule}までにご報告いたします。\n\n今後は再発防止に努めてまいります。何卒ご容赦くださいますようお願い申し上げます。\n\n${sender}`;
      translation = "Thành thật xin lỗi vì sự bất tiện đã gây ra. Tôi xin nêu rõ nguyên nhân và phương án khắc phục khẩn cấp, đồng thời cam kết phòng tránh tái diễn.";
    } else {
      subject = "【ご連絡】休暇（遅刻）のお願い";
      body = `${opener}\n\n私事で大変恐縮ですが、${schedule}にお休みをいただきたくご連絡いたしました。\n\n■ 理由・引き継ぎ\n${details || "・急用のため。担当タスクは事前に共有済みです。"}\n\n業務に支障が出ないよう調整しております。何卒よろしくお願い申し上げます。\n\n${sender}`;
      translation = "Xin phép được nghỉ/đến muộn vì việc cá nhân vào thời gian nêu trên. Các công việc liên quan đã được bàn giao đầy đủ.";
    }
    mannerTips = "Mail công việc Nhật nên ghi 【Tag】 ở đầu Subject, đặt kết luận lên đầu, chia gạch đầu dòng ■ rõ ràng và luôn kèm thời hạn cụ thể.";
    phrases = [
      { ja: "お忙しいところ恐れ入りますが", reading: "おいそがしいところおそれいりますが", vi: "Xin lỗi vì làm phiền lúc bận" },
      { ja: "ご確認いただけますでしょうか", reading: "ごかくにんいただけますでしょうか", vi: "Anh/chị có thể xác nhận giúp không ạ" }
    ];
  } else {
    if (scenario === "greeting-client") {
      subject = "新規お取引開始のご挨拶";
      body = `${rLine}\n\n拝啓　貴社におかれましては、ますますご清栄のこととお慶び申し上げます。\nこの度は、貴社とお取引の機会を賜り、心より御礼申し上げます。\n\n${details || "担当を務めさせていただきます" + sender + "と申します。迅速かつ丁寧な対応を心がけてまいります。"}\n\n略儀ながらメールにてご挨拶申し上げます。\n今後とも末永いお付き合いのほど、よろしくお願い申し上げます。\n\n敬具\n\n${closer}`;
      translation = "Kính gửi Quý Công ty, xin trân trọng cảm ơn cơ hội hợp tác giữa hai bên. Tôi là người phụ trách và cam kết sẽ hỗ trợ tận tâm, nhanh chóng.";
    } else if (scenario === "send-docs") {
      subject = "【資料送付】ご依頼資料のご送付について";
      body = `${rLine}\n\nいつも大変お世話になっております。\n${senderOrg ? `${senderOrg}の` : ""}${sender}でございます。\n\n先日ご依頼いただきました資料を添付にてお送りいたしますので、ご査収のほどお願い申し上げます。\n\n■ 送付資料\n${details || "・ご提案資料一式（PDF）"}\n\nご不明な点がございましたら、いつでもご連絡くださいませ。\n\n${closer}`;
      translation = "Xin gửi đính kèm bộ tài liệu Quý công ty đã yêu cầu. Xin vui lòng kiểm tra giúp chúng tôi, nếu có thắc mắc xin liên hệ bất cứ lúc nào.";
    } else if (scenario === "interview-thanks") {
      subject = "面接のお礼（" + sender + "）";
      body = `${rLine}\n\n先日はお忙しい中、面接のお時間をいただき誠にありがとうございました。\n貴社の開発体制や今後の展望について直接お話を伺い、入社への意欲が一層高まりました。\n\n${details || "ぜひ貴社の一員として技術力を活かし貢献したいと考えております。"}\n\n取り急ぎ、面接のお礼まで申し上げます。貴社のますますのご発展をお祈り申し上げます。\n\n${closer}`;
      translation = "Xin chân thành cảm ơn Quý công ty đã dành thời gian phỏng vấn. Sau buổi trao đổi, tôi càng mong muốn được gia nhập và đóng góp kỹ năng của mình.";
    } else {
      subject = "異動および業務引き継ぎのご挨拶";
      body = `${rLine}\n\nいつも大変お世話になっております。\nこの度、${schedule}付で異動することとなりましたのでご挨拶申し上げます。\n\n在任中は温かいご支援を賜り、誠にありがとうございました。\n${details || "後任者へしっかりと引き継ぎを行っておりますので、今後とも変わらぬご厚誼を賜りますようお願い申し上げます。"}\n\n${closer}`;
      translation = "Xin thông báo về việc chuyển bộ phận/bàn giao công việc. Cảm ơn sự hỗ trợ trong suốt thời gian qua, mọi đầu việc đã được bàn giao chu đáo cho người kế nhiệm.";
    }
    mannerTips = "Thư trang trọng (社外メール) dùng 拝啓...敬具 khi cần nghi thức cao, dùng 貴社 (trong văn viết) thay vì 御社 (trong văn nói). Khi gửi file đính kèm, nhớ dùng từ 'ご査収ください'.";
    phrases = [
      { ja: "ご査収のほどお願い申し上げます", reading: "ごさしゅうのほどおねがいもうしあげます", vi: "Xin vui lòng kiểm tra tài liệu đính kèm" },
      { ja: "貴社におかれましては", reading: "きしゃにおかれましては", vi: "Kính chúc Quý công ty (văn viết)" }
    ];
  }

  renderMailResult({
    subject,
    bodyJapanese: body,
    bodyVietnamese: translation,
    mannerTips,
    keyPhrases: phrases,
    provider: "Mẫu chuẩn Kotoba"
  });
}

async function generateMailWithAi(event) {
  event.preventDefault();
  const btn = $("#mail-ai-btn");
  btn.disabled = true;
  btn.textContent = "OpenAI đang soạn mail…";
  toast("OpenAI đang soạn mail chuẩn văn phong Nhật…", "info", 0);

  try {
    const scenarioSelect = $("#mail-scenario");
    const scenarioLabel = scenarioSelect?.options[scenarioSelect.selectedIndex]?.text || "";
    const result = await api("/api/mail/generate", {
      method: "POST",
      body: JSON.stringify({
        category: mailState.category,
        scenario: scenarioLabel,
        politeness: mailState.politeness,
        recipientName: $("#mail-recipient-name").value.trim(),
        recipientOrg: $("#mail-recipient-org").value.trim(),
        senderName: $("#mail-sender-name").value.trim(),
        senderOrg: $("#mail-sender-org").value.trim(),
        scheduleInfo: $("#mail-schedule").value.trim(),
        details: $("#mail-details").value.trim()
      })
    });
    renderMailResult(result);
    toast("OpenAI đã soạn xong email tiếng Nhật!", "success");
  } catch (error) {
    toast(error.message, "error");
  } finally {
    btn.disabled = false;
    btn.innerHTML = "✦ Soạn &amp; trau chuốt bằng OpenAI";
  }
}

function renderMailResult(data) {
  $("#mail-provider-badge").textContent = data.provider || "Mẫu chuẩn Kotoba";
  $("#mail-output-subject").value = data.subject || "";
  $("#mail-output-body").value = data.bodyJapanese || "";

  const transEl = $("#mail-output-translation");
  if (data.bodyVietnamese) {
    transEl.innerHTML = `<strong>Bản dịch tiếng Việt:</strong>\n${escapeHtml(data.bodyVietnamese)}`;
    transEl.hidden = false;
  } else {
    transEl.hidden = true;
  }

  const mannerEl = $("#mail-output-manner");
  if (data.mannerTips) {
    mannerEl.innerHTML = `<strong>💡 Lưu ý văn hóa (マナー):</strong> ${escapeHtml(data.mannerTips)}`;
    mannerEl.hidden = false;
  } else {
    mannerEl.hidden = true;
  }

  const phrases = Array.isArray(data.keyPhrases) ? data.keyPhrases : [];
  $("#mail-output-phrases").innerHTML = phrases.map((p) => `
    <div class="phrase-chip">
      <strong lang="ja">${escapeHtml(p.ja)}</strong>
      ${p.reading ? `<small>${escapeHtml(p.reading)}</small>` : ""}
      <span>${escapeHtml(p.vi)}</span>
    </div>
  `).join("");
}
