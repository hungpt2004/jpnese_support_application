/* =====================================================================
   KOTOBA LANDING INTERACTIONS
   - Interactive mini Flashcard/Concept sandbox on the hero showcase
   - Academic curriculum track tabs (Japanese N5-N1 / JLPT Mock / IT Career)
   ===================================================================== */
(function () {
  "use strict";

  const SANDBOX_DECK = [
    {
      pill: "THỬ NHANH · N2 IT",
      jp: "要件定義",
      reading: "ようけんていぎ · Hán Việt: YẾU KIỆN ĐỊNH NGHĨA",
      meaning: "Định nghĩa yêu cầu hệ thống"
    },
    {
      pill: "THỬ NHANH · KANJI N3",
      jp: "解決策",
      reading: "かいけつさく · Hán Việt: GIẢI QUYẾT SÁCH",
      meaning: "Giải pháp xử lý sự cố / bài toán"
    },
    {
      pill: "THỬ NHANH · NGỮ PHÁP N2",
      jp: "にもかかわらず",
      reading: "Bất chấp / Mặc dù · Văn viết & trang trọng",
      meaning: "Mặc dù đã có điều kiện trước đó nhưng kết quả vẫn..."
    },
    {
      pill: "THỬ NHANH · NIPPO",
      jp: "進捗共有",
      reading: "しんちょくきょうゆう · Hán Việt: TIẾN TRẠC CỘNG HỮU",
      meaning: "Chia sẻ tiến độ công việc hằng ngày"
    }
  ];

  const TRACK_CARDS = {
    study: [
      {
        icon: "言",
        cls: "feature-vocab",
        num: "01 / GIÁO TRÌNH & SRS",
        title: "Từ vựng Mimikara & Anki",
        desc: "Học theo từng bài sách Mimikara N2, sổ từ cá nhân, kiểm tra cộng dồn mỗi 10 từ và mini-game.",
        previewHtml: '<div class="mini-vocab"><span>要件定義 <small>ようけんていぎ</small></span><b>Định nghĩa yêu cầu</b><i>SM-2 · SẴN SÀNG</i></div>'
      },
      {
        icon: "漢",
        cls: "feature-interview",
        num: "02 / HÁN TỰ & NGỮ PHÁP",
        title: "2.211 Kanji & Ngữ pháp N5–N1",
        desc: "Xem thứ tự nét viết KanjiVG, vẽ tay nhận diện chữ, tra cấu trúc ngữ pháp và từ đồng âm dễ nhầm.",
        previewHtml: '<div class="mini-chat"><span>温故知新 <small>JLPT N2 · 12 nét</small></span><strong>〜にもかかわらず</strong><b>Mặc dù · Cấu trúc trọng tâm N2</b></div>'
      },
      {
        icon: "訳",
        cls: "feature-ai",
        num: "03 / ĐỌC DỊCH & CHẤM SỬA",
        title: "Luyện dịch Kuromoji theo ngày",
        desc: "Tách Furigana tự động, tô màu từ vựng theo cấp N5–N1 và chấm sửa chi tiết từng câu văn Nhật–Việt.",
        previewHtml: '<div class="mini-answer"><span>PHÂN TÍCH TỰ ĐỘNG</span><strong>N5 → N1 Color · Sửa lỗi tự nhiên</strong><i>CHUẨN VĂN PHONG NHẬT</i></div>'
      }
    ],
    jlpt: [
      {
        icon: "試",
        cls: "feature-vocab",
        num: "01 / KHO ĐỀ CHUẨN JLPT",
        title: "Đề thi thật 07/2025 & PowerDrill",
        desc: "Tách đúng cấu trúc từng cấp N5–N1 theo từng phần Goi, Ngữ pháp, Đọc hiểu và Nghe hiểu.",
        previewHtml: '<div class="mini-vocab"><span>JLPT N2 07/2025 <small>105 phút</small></span><b>69 câu đủ ca Goi · Đọc</b><i>CHUẨN CẤU TRÚC THI</i></div>'
      },
      {
        icon: "記",
        cls: "feature-interview",
        num: "02 / LÀM ĐỀ KIỂU STUDY4",
        title: "Highlight, Note & Giải thích",
        desc: "Tô sáng đoạn văn ngay trên đề đọc, lưu ghi chú cá nhân và đối chiếu đáp án chi tiết sau khi nộp.",
        previewHtml: '<div class="mini-chat"><span>BÀI ĐỌC TRUNG VĂN <small>Đã ghi chú 2 đoạn</small></span><strong>148 / 180 điểm</strong><b>Phân tích bẫy & từ khóa câu</b></div>'
      },
      {
        icon: "法",
        cls: "feature-ai",
        num: "03 / MẸO THI ĐẠT ĐIỂM CAO",
        title: "Chiến lược từng Mondai",
        desc: "Tổng hợp mẫu câu dễ nhầm trong phần ★ sắp xếp câu, tìm thông tin nhanh và nhận diện ý chính.",
        previewHtml: '<div class="mini-answer"><span>MẸO ĐỌC HIỂU N2–N1</span><strong>Chú ý liên từ chuyển ý &amp; chủ ngữ</strong><i>TIẾT KIỆM THỜI GIAN</i></div>'
      }
    ],
    career: [
      {
        icon: "対",
        cls: "feature-vocab",
        num: "01 / PHỎNG VẤN NGÀNH IT",
        title: "Dev · Cloud · Infra · Shinsotsu",
        desc: "Luyện bộ câu hỏi phỏng vấn theo chuyên ngành IT Nhật, chuyển câu chuyện cá nhân thành câu trả lời chuẩn.",
        previewHtml: '<div class="mini-vocab"><span>面接質問 <small>Dev / Cloud</small></span><b>障害対応の経験は？</b><i>PHẢN HỒI THEO STAR</i></div>'
      },
      {
        icon: "報",
        cls: "feature-interview",
        num: "02 / BÁO CÁO NIPPO CHUẨN",
        title: "Viết Nippo theo quy tắc sếp Nhật",
        desc: "Tách rõ mục đích, mục tiêu định lượng, kết quả và hành động kế tiếp phù hợp văn phong doanh nghiệp Nhật.",
        previewHtml: '<div class="mini-chat"><span>日報 <small>株式会社・Thực tập / Kỹ sư</small></span><strong>目的 · 目標 · 結果 · ネクストアクション</strong><b>Chuẩn chỉnh cấu trúc báo cáo</b></div>'
      },
      {
        icon: "話",
        cls: "feature-ai",
        num: "03 / KAIWA & EMAIL KEIGO",
        title: "Soạn Email & Phòng Kaiwa",
        desc: "Mẫu kính ngữ công sở gửi khách hàng và đồng nghiệp cùng phòng luyện nói tiếng Nhật theo chủ đề.",
        previewHtml: '<div class="mini-answer"><span>KEIGO BUSINESS</span><strong>お世話になっております。</strong><i>TỰ TIN GIAO TIẾP MỖI NGÀY</i></div>'
      }
    ]
  };

  function initLandingInteractions() {
    const root = document.getElementById("landing-page");
    if (!root || root.dataset.landingInteractiveBound === "true") return;
    root.dataset.landingInteractiveBound = "true";

    // 1) Interactive Hero Sandbox Card
    let sandboxIdx = 0;
    const jpEl = document.getElementById("landing-sandbox-jp");
    const readingEl = document.getElementById("landing-sandbox-reading");
    const meaningEl = document.getElementById("landing-sandbox-meaning");
    const revealBtn = document.getElementById("landing-sandbox-reveal");
    const nextBtn = document.getElementById("landing-sandbox-next");
    const pillEl = root.querySelector(".sandbox-pill");

    const paintSandbox = (revealed) => {
      const card = SANDBOX_DECK[sandboxIdx % SANDBOX_DECK.length];
      if (!card) return;
      if (pillEl) pillEl.textContent = card.pill;
      if (jpEl) jpEl.textContent = card.jp;
      if (readingEl) readingEl.textContent = card.reading;
      if (meaningEl) {
        meaningEl.textContent = card.meaning;
        meaningEl.hidden = !revealed;
      }
      if (revealBtn) {
        revealBtn.setAttribute("aria-expanded", String(Boolean(revealed)));
        revealBtn.textContent = revealed ? "Ẩn nghĩa" : "Xem nghĩa";
        revealBtn.classList.toggle("is-revealed", Boolean(revealed));
      }
    };

    revealBtn?.addEventListener("click", () => {
      const currentlyOpen = revealBtn.getAttribute("aria-expanded") === "true";
      paintSandbox(!currentlyOpen);
    });

    nextBtn?.addEventListener("click", () => {
      sandboxIdx = (sandboxIdx + 1) % SANDBOX_DECK.length;
      paintSandbox(false);
    });

    // 2) Interactive Academic Track Tabs
    const tabBtns = root.querySelectorAll("[data-landing-track]");
    const trackGrid = document.getElementById("landing-track-grid");
    tabBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.landingTrack || "study";
        const items = TRACK_CARDS[key];
        if (!items || !trackGrid) return;

        tabBtns.forEach((b) => {
          const active = b === btn;
          b.classList.toggle("is-active", active);
          b.setAttribute("aria-selected", String(active));
        });

        trackGrid.innerHTML = items.map((item) => `
          <article class="landing-feature-card ${item.cls} is-visible" data-scroll-reveal>
            <div class="landing-feature-icon">${item.icon}</div>
            <span class="landing-feature-number">${item.num}</span>
            <h3>${item.title}</h3>
            <p>${item.desc}</p>
            ${item.previewHtml}
          </article>
        `).join("");
      });
    });
  }

  window.initLandingInteractions = initLandingInteractions;
})();
