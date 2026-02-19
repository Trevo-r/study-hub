/**
 * StudyHub — app.js
 * ==================
 * Handles all frontend logic:
 *   - View routing (home → flashcards / quiz)
 *   - API calls to the Flask backend via Fetch
 *   - Flashcard flip animation & navigation
 *   - Quiz option selection, answer checking, score tally
 *
 * Architecture: one module-style IIFE keeps state out of global scope.
 */

(() => {
  "use strict";

  // ─────────────────────────────────────────────────────────────────────
  // State
  // ─────────────────────────────────────────────────────────────────────

  const state = {
    currentSubject: null,   // { id, name, icon }
    flashcards: [],         // array of { id, front, back }
    fcIndex: 0,             // current flashcard index
    fcFlipped: false,
    seenCards: new Set(),

    quizQuestions: [],      // array of question objects
    quizIndex: 0,
    score: 0,
    answered: false,        // has the user answered the current question?
  };

  // ─────────────────────────────────────────────────────────────────────
  // DOM refs — collected once on load
  // ─────────────────────────────────────────────────────────────────────

  const $ = id => document.getElementById(id);

  const dom = {
    // Views
    viewHome:        $("view-home"),
    viewFlashcards:  $("view-flashcards"),
    viewQuiz:        $("view-quiz"),

    // Home
    subjectGrid:     $("subject-grid"),

    // Modal
    modalOverlay:    $("modal-overlay"),
    modalIcon:       $("modal-subject-icon"),
    modalName:       $("modal-subject-name"),
    modalFlashcard:  $("modal-flashcard-btn"),
    modalQuiz:       $("modal-quiz-btn"),
    modalClose:      $("modal-close-btn"),

    // Flashcard view
    fcSubjectName:   $("fc-subject-name"),
    fcProgress:      $("fc-progress"),
    fcScene:         $("fc-scene"),
    fcCard:          $("fc-card"),
    fcFront:         $("fc-front-text"),
    fcBack:          $("fc-back-text"),
    fcPrev:          $("fc-prev-btn"),
    fcNext:          $("fc-next-btn"),
    fcDots:          $("fc-dots"),
    fcComplete:      $("fc-complete"),
    fcRestart:       $("fc-restart-btn"),
    fcQuizBtn:       $("fc-quiz-btn"),
    fcBackBtn:       $("fc-back-btn"),

    // Quiz view
    quizSubjectName: $("quiz-subject-name"),
    quizProgress:    $("quiz-progress"),
    quizProgressBar: $("quiz-progress-bar"),
    quizQuestionCard:$("quiz-question-card"),
    quizQuestion:    $("quiz-question-text"),
    quizOptions:     $("quiz-options"),
    quizExplanation: $("quiz-explanation"),
    quizExplText:    $("quiz-explanation-text"),
    quizNextBtn:     $("quiz-next-btn"),
    quizScoreScreen: $("quiz-score-screen"),
    quizScoreNum:    $("quiz-score-num"),
    quizScoreDenom:  $("quiz-score-denom"),
    quizScoreHead:   $("quiz-score-heading"),
    quizScoreSub:    $("quiz-score-sub"),
    quizRetry:       $("quiz-retry-btn"),
    quizHome:        $("quiz-home-btn"),
    quizBackBtn:     $("quiz-back-btn"),
  };

  // ─────────────────────────────────────────────────────────────────────
  // View router — show one section, hide others
  // ─────────────────────────────────────────────────────────────────────

  function showView(name) {
    ["home", "flashcards", "quiz"].forEach(v => {
      const el = dom[`view${v.charAt(0).toUpperCase() + v.slice(1)}`];
      el.classList.toggle("active", v === name);
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // ─────────────────────────────────────────────────────────────────────
  // API helpers
  // ─────────────────────────────────────────────────────────────────────

  async function apiFetch(path) {
    const res = await fetch(path);
    if (!res.ok) throw new Error(`HTTP ${res.status} at ${path}`);
    return res.json();
  }

  async function apiPost(path, body) {
    const res = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} at ${path}`);
    return res.json();
  }

  // ─────────────────────────────────────────────────────────────────────
  // HOME — load and render subjects
  // ─────────────────────────────────────────────────────────────────────

  async function loadSubjects() {
    try {
      const subjects = await apiFetch("/api/subjects");
      renderSubjects(subjects);
    } catch (err) {
      dom.subjectGrid.innerHTML =
        `<p style="color:var(--wrong)">⚠️ Could not load subjects. Is the server running?</p>`;
      console.error(err);
    }
  }

  function renderSubjects(subjects) {
    dom.subjectGrid.innerHTML = subjects
      .map(
        s => `
        <div class="subject-card" data-id="${s.id}" data-name="${s.name}" data-icon="${s.icon}"
             role="button" tabindex="0" aria-label="Study ${s.name}">
          <span class="subject-icon">${s.icon}</span>
          <p class="subject-name">${s.name}</p>
          <div class="subject-stats">
            <span class="stat-chip">🃏 ${s.flashcard_count} cards</span>
            <span class="stat-chip">📝 ${s.quiz_count} questions</span>
          </div>
        </div>`
      )
      .join("");

    // Attach click listeners to each subject card
    dom.subjectGrid.querySelectorAll(".subject-card").forEach(card => {
      card.addEventListener("click", () => openSubjectModal(card.dataset));
      card.addEventListener("keydown", e => {
        if (e.key === "Enter" || e.key === " ") openSubjectModal(card.dataset);
      });
    });
  }

  // ─────────────────────────────────────────────────────────────────────
  // MODAL — subject action chooser
  // ─────────────────────────────────────────────────────────────────────

  function openSubjectModal({ id, name, icon }) {
    state.currentSubject = { id: Number(id), name, icon };
    dom.modalIcon.textContent = icon;
    dom.modalName.textContent = name;
    dom.modalOverlay.classList.remove("hidden");
    dom.modalClose.focus();
  }

  function closeModal() {
    dom.modalOverlay.classList.add("hidden");
  }

  dom.modalClose.addEventListener("click", closeModal);
  dom.modalOverlay.addEventListener("click", e => {
    if (e.target === dom.modalOverlay) closeModal();
  });

  dom.modalFlashcard.addEventListener("click", () => {
    closeModal();
    startFlashcards(state.currentSubject);
  });

  dom.modalQuiz.addEventListener("click", () => {
    closeModal();
    startQuiz(state.currentSubject);
  });

  // ─────────────────────────────────────────────────────────────────────
  // FLASHCARD MODE
  // ─────────────────────────────────────────────────────────────────────

  async function startFlashcards(subject) {
    dom.fcSubjectName.textContent = subject.name;
    dom.fcComplete.classList.add("hidden");
    state.fcIndex = 0;
    state.seenCards = new Set();

    showView("flashcards");

    try {
      state.flashcards = await apiFetch(`/api/flashcards/${subject.id}`);
      renderFlashcard();
      renderDots();
    } catch (err) {
      alert("Failed to load flashcards. Please refresh.");
      console.error(err);
    }
  }

  function renderFlashcard() {
    const cards = state.flashcards;
    const i = state.fcIndex;
    if (!cards.length) return;

    // Reset flip state
    state.fcFlipped = false;
    dom.fcCard.classList.remove("is-flipped");

    dom.fcFront.textContent = cards[i].front;
    dom.fcBack.textContent  = cards[i].back;
    dom.fcProgress.textContent = `${i + 1} / ${cards.length}`;

    // Disable prev on first card
    dom.fcPrev.disabled = i === 0;

    // Mark as seen
    state.seenCards.add(i);
    updateDots();

    // Show completion banner when all cards seen
    if (state.seenCards.size === cards.length) {
      dom.fcComplete.classList.remove("hidden");
    }
  }

  function renderDots() {
    const n = state.flashcards.length;
    dom.fcDots.innerHTML = Array.from({ length: n }, (_, i) =>
      `<span class="dot" data-idx="${i}" title="Card ${i + 1}"></span>`
    ).join("");
  }

  function updateDots() {
    dom.fcDots.querySelectorAll(".dot").forEach((dot, i) => {
      dot.classList.toggle("active", i === state.fcIndex);
      dot.classList.toggle("seen",   state.seenCards.has(i) && i !== state.fcIndex);
    });
  }

  // Flip on click/keyboard
  dom.fcScene.addEventListener("click", () => {
    state.fcFlipped = !state.fcFlipped;
    dom.fcCard.classList.toggle("is-flipped", state.fcFlipped);
  });
  dom.fcScene.addEventListener("keydown", e => {
    if (e.key === "Enter" || e.key === " ") dom.fcScene.click();
  });

  dom.fcNext.addEventListener("click", () => {
    if (state.fcIndex < state.flashcards.length - 1) {
      state.fcIndex++;
      renderFlashcard();
    }
  });

  dom.fcPrev.addEventListener("click", () => {
    if (state.fcIndex > 0) {
      state.fcIndex--;
      renderFlashcard();
    }
  });

  dom.fcRestart.addEventListener("click", () => {
    state.fcIndex = 0;
    state.seenCards = new Set();
    dom.fcComplete.classList.add("hidden");
    renderFlashcard();
    renderDots();
  });

  // "Take Quiz" shortcut from completion banner
  dom.fcQuizBtn.addEventListener("click", () => {
    startQuiz(state.currentSubject);
  });

  dom.fcBackBtn.addEventListener("click", () => showView("home"));

  // ─────────────────────────────────────────────────────────────────────
  // QUIZ MODE
  // ─────────────────────────────────────────────────────────────────────

  async function startQuiz(subject) {
    dom.quizSubjectName.textContent = subject.name;
    state.quizIndex = 0;
    state.score = 0;

    // Reset UI
    dom.quizScoreScreen.classList.add("hidden");
    dom.quizQuestionCard.classList.remove("hidden");
    dom.quizProgressBar.style.width = "0%";

    showView("quiz");

    try {
      state.quizQuestions = await apiFetch(`/api/quiz/${subject.id}`);
      renderQuizQuestion();
    } catch (err) {
      alert("Failed to load quiz. Please refresh.");
      console.error(err);
    }
  }

  function renderQuizQuestion() {
    const q = state.quizQuestions[state.quizIndex];
    const total = state.quizQuestions.length;
    state.answered = false;

    // Header
    dom.quizProgress.textContent = `Q ${state.quizIndex + 1} / ${total}`;
    dom.quizProgressBar.style.width = `${(state.quizIndex / total) * 100}%`;

    // Question text
    dom.quizQuestion.textContent = q.question;

    // Option buttons — key labels are A, B, C, D displayed in order
    const labels = ["A", "B", "C", "D"];
    dom.quizOptions.innerHTML = q.options
      .map((opt, idx) =>
        `<button class="option-btn" data-key="${opt.key}" aria-label="Option ${labels[idx]}: ${opt.text}">
           <span class="option-key">${labels[idx]}</span>
           <span>${opt.text}</span>
         </button>`
      )
      .join("");

    // Attach click listener to each option
    dom.quizOptions.querySelectorAll(".option-btn").forEach(btn => {
      btn.addEventListener("click", () => submitAnswer(btn, q));
    });

    // Reset explanation and next button
    dom.quizExplanation.classList.add("hidden");
    dom.quizNextBtn.disabled = true;
    dom.quizNextBtn.textContent =
      state.quizIndex === total - 1 ? "See Results 🎉" : "Next Question →";
  }

  async function submitAnswer(selectedBtn, question) {
    if (state.answered) return;   // prevent double-submit
    state.answered = true;

    const selectedKey = selectedBtn.dataset.key;

    // Disable all options immediately
    dom.quizOptions.querySelectorAll(".option-btn").forEach(b => (b.disabled = true));

    try {
      // Ask the backend to validate — keeps answer logic server-side
      const result = await apiPost("/api/check_answer", {
        question_id:     question.id,
        selected_option: selectedKey,
      });

      if (result.correct) {
        state.score++;
        selectedBtn.classList.add("correct");
      } else {
        selectedBtn.classList.add("wrong");
        // Highlight the correct answer in green
        dom.quizOptions.querySelectorAll(".option-btn").forEach(b => {
          if (b.dataset.key === result.correct_option) b.classList.add("correct");
        });
      }

      // Show explanation
      dom.quizExplText.textContent    = result.explanation;
      dom.quizExplanation.classList.remove("hidden");
      dom.quizNextBtn.disabled = false;

    } catch (err) {
      alert("Error checking answer. Please try again.");
      dom.quizOptions.querySelectorAll(".option-btn").forEach(b => (b.disabled = false));
      state.answered = false;
      console.error(err);
    }
  }

  dom.quizNextBtn.addEventListener("click", () => {
    state.quizIndex++;
    if (state.quizIndex < state.quizQuestions.length) {
      renderQuizQuestion();
    } else {
      showScoreScreen();
    }
  });

  function showScoreScreen() {
    const total = state.quizQuestions.length;
    const pct   = Math.round((state.score / total) * 100);

    dom.quizQuestionCard.classList.add("hidden");
    dom.quizScoreScreen.classList.remove("hidden");

    // Fill progress bar to 100%
    dom.quizProgressBar.style.width = "100%";

    dom.quizScoreNum.textContent   = state.score;
    dom.quizScoreDenom.textContent = `/ ${total} correct`;

    let heading, sub;
    if (pct === 100) {
      heading = "Perfect score! 🌟";
      sub     = "Exceptional — you've mastered this topic.";
    } else if (pct >= 70) {
      heading = "Great work! 💪";
      sub     = `${pct}% — You're making solid progress.`;
    } else if (pct >= 40) {
      heading = "Keep going! 📚";
      sub     = `${pct}% — Review the flashcards and try again.`;
    } else {
      heading = "Time to review 🔍";
      sub     = `${pct}% — Don't worry, go through the cards and try once more.`;
    }

    dom.quizScoreHead.textContent = heading;
    dom.quizScoreSub.textContent  = sub;
  }

  dom.quizRetry.addEventListener("click", () => {
    startQuiz(state.currentSubject);
  });

  dom.quizHome.addEventListener("click", () => showView("home"));
  dom.quizBackBtn.addEventListener("click", () => showView("home"));

  // ─────────────────────────────────────────────────────────────────────
  // Keyboard accessibility — close modal with Escape
  // ─────────────────────────────────────────────────────────────────────

  document.addEventListener("keydown", e => {
    if (e.key === "Escape") closeModal();
  });

  // ─────────────────────────────────────────────────────────────────────
  // Boot
  // ─────────────────────────────────────────────────────────────────────

  showView("home");
  loadSubjects();
})();