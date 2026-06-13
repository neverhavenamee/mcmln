/**
 * MLN111 MCQ Studio - Application Core Logic
 * Handles Practice, Exam, Review, and Browse modes with local persistence.
 */

// Global App State
const state = {
    // Loaded Questions Data
    questions: [],
    
    // User progress saved in localStorage
    userProgress: {
        answeredQuestions: {}, // questionId -> { selected: 'A', isCorrect: true/false }
        bookmarks: [],          // Array of questionIds
        wrongAnswers: []        // Array of questionIds
    },
    
    // Active View ID
    activeView: 'dashboard-view',
    
    // Practice Mode State
    practice: {
        questions: [],
        currentIndex: 0,
        isAnswered: false,
        selectedOption: null
    },
    
    // Mock Exam State
    exam: {
        questions: [],
        answers: {}, // questionId -> selectedOption
        flagged: [],  // Array of questionIds
        activeIndex: 0,
        timeRemaining: 0,
        timerInterval: null,
        totalTime: 0,
        size: 50
    },
    
    // Active Review Tab: 'wrong' or 'bookmark'
    reviewTab: 'wrong',
    
    // Search / Browse Cache
    search: {
        keyword: '',
        range: 'all'
    }
};

// Motivational Philosophy Quotes
const MOTIVATIONAL_QUOTES = [
    "Lý luận biện chứng là chìa khóa mở ra tư duy hệ thống và khoa học.",
    "Ý thức xã hội luôn phản ánh tồn tại xã hội, nhưng nó có tính độc lập tương đối.",
    "Học Triết học không chỉ để giải thích thế giới, mà chủ yếu là để cải tạo thế giới.",
    "Sự phát triển là một quá trình tiến lên theo đường quanh co khúc khuỷu, chứ không thẳng tắp.",
    "Quy luật lượng chất dạy chúng ta tích lũy đủ về lượng để tạo nên bước nhảy về chất.",
    "Mâu thuẫn là nguồn gốc và động lực của mọi sự vận động và phát triển."
];

// Document Ready Initializer
document.addEventListener('DOMContentLoaded', () => {
    // 1. Load Data
    if (window.QUESTIONS_DATA && Array.isArray(window.QUESTIONS_DATA)) {
        state.questions = window.QUESTIONS_DATA;
    } else {
        console.error("Dữ liệu câu hỏi QUESTIONS_DATA không hợp lệ.");
        alert("Lỗi tải dữ liệu câu hỏi. Vui lòng tải lại trang.");
        return;
    }
    
    // 2. Load Progress from Storage
    loadProgress();
    
    // 3. Bind UI Nav Events
    initNavigation();
    
    // 4. Update Stats Dashboard
    updateDashboardStats();
    
    // 5. Initialize Mode Bindings
    initDashboardView();
    initPracticeView();
    initExamView();
    initReviewView();
    initSearchView();
    
    // 6. Mobile Side Drawer toggling
    initMobileNav();
});

// ==========================================================================
// LocalStorage Progress Management
// ==========================================================================
function loadProgress() {
    const saved = localStorage.getItem('mln111_progress');
    if (saved) {
        try {
            const parsed = JSON.parse(saved);
            state.userProgress.answeredQuestions = parsed.answeredQuestions || {};
            state.userProgress.bookmarks = parsed.bookmarks || [];
            state.userProgress.wrongAnswers = parsed.wrongAnswers || [];
        } catch (e) {
            console.error("Error parsing progress data", e);
        }
    }
}

function saveProgress() {
    localStorage.setItem('mln111_progress', JSON.stringify(state.userProgress));
    updateDashboardStats();
}

function resetAllData() {
    if (confirm("Bạn có chắc chắn muốn xóa tất cả lịch sử làm bài, các câu đã lưu (Bookmarks) và câu làm sai? Hành động này không thể hoàn tác.")) {
        state.userProgress = {
            answeredQuestions: {},
            bookmarks: [],
            wrongAnswers: []
        };
        saveProgress();
        alert("Đã đặt lại thành công! Bạn có thể học lại từ đầu.");
        switchView('dashboard-view');
        // Refresh grids and status
        updateDashboardStats();
    }
}

// ==========================================================================
// View Switching & Sidebar Navigation
// ==========================================================================
function initNavigation() {
    // Sidebar nav items
    const navItems = document.querySelectorAll('.nav-item');
    navItems.forEach(item => {
        item.addEventListener('click', () => {
            navItems.forEach(i => i.classList.remove('active'));
            item.classList.add('active');
            
            const target = item.getAttribute('data-target');
            switchView(target);
            
            // Close mobile menu if open
            document.getElementById('sidebar').classList.remove('mobile-open');
        });
    });
    
    // Sync active state if views are switched elsewhere
    window.syncNavHighlight = function(viewId) {
        navItems.forEach(i => {
            if (i.getAttribute('data-target') === viewId) {
                i.classList.add('active');
            } else {
                i.classList.remove('active');
            }
        });
    };
}

function switchView(viewId) {
    // Clear exam interval if leaving exam view
    if (state.activeView === 'exam-view' && viewId !== 'exam-view') {
        if (state.exam.timerInterval) {
            clearInterval(state.exam.timerInterval);
        }
    }
    
    // Hide all views
    const views = document.querySelectorAll('.app-view');
    views.forEach(view => view.classList.remove('active'));
    
    // Show target view
    const target = document.getElementById(viewId);
    if (target) {
        target.classList.add('active');
        state.activeView = viewId;
        
        // Trigger page-specific loads
        if (viewId === 'dashboard-view') {
            updateDashboardStats();
        } else if (viewId === 'review-view') {
            renderReviewList();
        } else if (viewId === 'search-view') {
            renderSearchResults();
        }
    }
    
    // Sync nav links highlight
    if (window.syncNavHighlight) {
        window.syncNavHighlight(viewId);
    }
    
    // Scroll view content to top
    document.querySelector('.content-area').scrollTop = 0;
}

function initMobileNav() {
    const menuBtn = document.getElementById('mobile-menu-btn');
    const sidebar = document.querySelector('.sidebar');
    const themeBtn = document.getElementById('theme-toggle-btn');
    const mobileThemeBtn = document.getElementById('mobile-theme-btn');
    const htmlEl = document.documentElement;
    
    menuBtn.addEventListener('click', () => {
        sidebar.classList.toggle('mobile-open');
    });
    
    // Close sidebar when clicking outside on mobile
    document.addEventListener('click', (e) => {
        if (window.innerWidth <= 768 && sidebar.classList.contains('mobile-open')) {
            if (!sidebar.contains(e.target) && e.target !== menuBtn && !menuBtn.contains(e.target)) {
                sidebar.classList.remove('mobile-open');
            }
        }
    });

    // Theme toggler logic
    function toggleTheme() {
        const currentTheme = htmlEl.getAttribute('data-theme');
        const nextTheme = currentTheme === 'dark' ? 'light' : 'dark';
        htmlEl.setAttribute('data-theme', nextTheme);
        
        // Update labels
        const icon = nextTheme === 'dark' ? '<i class="fa-solid fa-moon"></i>' : '<i class="fa-solid fa-sun"></i>';
        const label = nextTheme === 'dark' ? 'Giao diện tối' : 'Giao diện sáng';
        themeBtn.innerHTML = `${icon} <span>${label}</span>`;
        mobileThemeBtn.innerHTML = nextTheme === 'dark' ? '<i class="fa-solid fa-moon"></i>' : '<i class="fa-solid fa-sun"></i>';
        
        localStorage.setItem('mln111_theme', nextTheme);
    }
    
    themeBtn.addEventListener('click', toggleTheme);
    mobileThemeBtn.addEventListener('click', toggleTheme);
    
    // Restore saved theme
    const savedTheme = localStorage.getItem('mln111_theme') || 'dark';
    htmlEl.setAttribute('data-theme', savedTheme);
    const icon = savedTheme === 'dark' ? '<i class="fa-solid fa-moon"></i>' : '<i class="fa-solid fa-sun"></i>';
    const label = savedTheme === 'dark' ? 'Giao diện tối' : 'Giao diện sáng';
    themeBtn.innerHTML = `${icon} <span>${label}</span>`;
    mobileThemeBtn.innerHTML = savedTheme === 'dark' ? '<i class="fa-solid fa-moon"></i>' : '<i class="fa-solid fa-sun"></i>';
}

// ==========================================================================
// Dashboard View & Statistics Updates
// ==========================================================================
function updateDashboardStats() {
    const answeredKeys = Object.keys(state.userProgress.answeredQuestions);
    const totalCount = state.questions.length || 581;
    const completedCount = answeredKeys.length;
    
    // Calculate complete percent
    const percentComplete = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
    
    // Calculate accuracy
    let correctCount = 0;
    answeredKeys.forEach(key => {
        if (state.userProgress.answeredQuestions[key].isCorrect) {
            correctCount++;
        }
    });
    const accuracyPercent = completedCount > 0 ? Math.round((correctCount / completedCount) * 100) : 0;
    
    // Update stats nodes
    document.getElementById('stat-completed').innerText = `${completedCount}/${totalCount}`;
    document.getElementById('stat-percent-complete').innerText = `${percentComplete}% tổng số câu hỏi`;
    document.getElementById('stat-progress-bar').style.width = `${percentComplete}%`;
    document.getElementById('stat-accuracy').innerText = `${accuracyPercent}%`;
    document.getElementById('stat-bookmarks').innerText = state.userProgress.bookmarks.length;
    document.getElementById('stat-wrong').innerText = state.userProgress.wrongAnswers.length;
    
    // Update badges in tabs
    document.getElementById('wrong-count-badge').innerText = state.userProgress.wrongAnswers.length;
    document.getElementById('bookmark-count-badge').innerText = state.userProgress.bookmarks.length;
}

function initDashboardView() {
    // Set random motivational quote
    const randQuote = MOTIVATIONAL_QUOTES[Math.floor(Math.random() * MOTIVATIONAL_QUOTES.length)];
    document.querySelector('#motivation-quote p').innerText = `"${randQuote}"`;
    
    // Buttons in dashboard
    document.getElementById('start-practice-btn').addEventListener('click', startPracticeFromConfig);
    document.getElementById('start-exam-btn').addEventListener('click', startExamFromConfig);
    document.getElementById('reset-data-btn').addEventListener('click', resetAllData);
}

// ==========================================================================
// Practice Mode Logic
// ==========================================================================
function startPracticeFromConfig() {
    const rangeVal = document.getElementById('practice-range').value;
    const shuffleVal = document.getElementById('practice-shuffle').checked;
    
    let baseList = [];
    
    if (rangeVal === 'all') {
        baseList = [...state.questions];
    } else if (rangeVal === 'bookmarks') {
        baseList = state.questions.filter(q => state.userProgress.bookmarks.includes(q.id));
        if (baseList.length === 0) {
            alert("Bạn chưa lưu (bookmark) câu hỏi nào! Hãy luyện tập và nhấn biểu tượng bookmark ở góc trên để lưu câu hỏi.");
            return;
        }
    } else if (rangeVal === 'wrong') {
        baseList = state.questions.filter(q => state.userProgress.wrongAnswers.includes(q.id));
        if (baseList.length === 0) {
            alert("Tuyệt vời! Bạn không có câu hỏi làm sai nào vào lúc này.");
            return;
        }
    } else {
        // Range like "1-100"
        const parts = rangeVal.split('-');
        const startIdx = parseInt(parts[0]);
        const endIdx = parseInt(parts[1]);
        baseList = state.questions.filter(q => q.id >= startIdx && q.id <= endIdx);
    }
    
    // Apply shuffle if toggled
    if (shuffleVal) {
        baseList = shuffleArray(baseList);
    }
    
    state.practice.questions = baseList;
    state.practice.currentIndex = 0;
    state.practice.isAnswered = false;
    state.practice.selectedOption = null;
    
    // Set current range title text
    let rangeText = "";
    if (rangeVal === 'all') rangeText = "Toàn bộ câu hỏi";
    else if (rangeVal === 'bookmarks') rangeText = "Danh sách câu hỏi đã lưu";
    else if (rangeVal === 'wrong') rangeText = "Danh sách câu làm sai";
    else rangeText = `Câu hỏi từ ${rangeVal}`;
    
    if (shuffleVal) rangeText += " (Trộn ngẫu nhiên)";
    document.getElementById('practice-current-range-text').innerText = `Phạm vi: ${rangeText}`;
    
    // Go to Practice view
    switchView('practice-view');
    renderPracticeQuestion();
}

function renderPracticeQuestion() {
    const pState = state.practice;
    if (pState.questions.length === 0) {
        alert("Không có câu hỏi nào để hiển thị.");
        switchView('dashboard-view');
        return;
    }
    
    const q = pState.questions[pState.currentIndex];
    
    // Reset state for new question
    pState.isAnswered = false;
    pState.selectedOption = null;
    
    // Update labels
    document.getElementById('practice-q-number').innerText = `Câu hỏi ${pState.currentIndex + 1}/${pState.questions.length}`;
    document.getElementById('practice-q-id').innerText = `ID: #${q.id}`;
    
    // Format question text with HTML line breaks if there is a poem or multi-line
    document.getElementById('practice-q-text').innerText = q.question;
    
    // Clear and render options
    const optionsContainer = document.getElementById('practice-options-list');
    optionsContainer.innerHTML = '';
    
    // Check if bookmark active
    const bookmarkBtn = document.getElementById('practice-bookmark-btn');
    if (state.userProgress.bookmarks.includes(q.id)) {
        bookmarkBtn.classList.add('active');
        bookmarkBtn.innerHTML = '<i class="fa-solid fa-bookmark"></i>';
    } else {
        bookmarkBtn.classList.remove('active');
        bookmarkBtn.innerHTML = '<i class="fa-regular fa-bookmark"></i>';
    }
    
    // Hide explanation box initially
    document.getElementById('practice-explanation-box').classList.add('hidden');
    document.getElementById('practice-check-btn').innerHTML = '<i class="fa-regular fa-eye"></i> Hiện đáp án';
    
    // Create options
    q.options.forEach(opt => {
        const item = document.createElement('div');
        item.className = 'option-item';
        item.setAttribute('data-key', opt.key);
        
        item.innerHTML = `
            <div class="option-letter">${opt.key}</div>
            <div class="option-text">${opt.text}</div>
        `;
        
        item.addEventListener('click', () => handlePracticeSelect(opt.key, item));
        optionsContainer.appendChild(item);
    });
}

function handlePracticeSelect(key, itemElement) {
    const pState = state.practice;
    if (pState.isAnswered) return; // Prevent clicking after answered
    
    pState.isAnswered = true;
    pState.selectedOption = key;
    
    const q = pState.questions[pState.currentIndex];
    const isCorrect = q.answer.includes(key); // Fits single/multiple selection
    
    // Style chosen item
    if (isCorrect) {
        itemElement.classList.add('correct');
        // Record progress
        recordQuestionAnswer(q.id, key, true);
    } else {
        itemElement.classList.add('incorrect');
        // Record progress
        recordQuestionAnswer(q.id, key, false);
        
        // Highlight correct answer
        highlightCorrectOption('practice-options-list', q.answer);
    }
    
    // Reveal explanations
    revealPracticeExplanation(q);
}

function revealPracticeExplanation(q) {
    const expBox = document.getElementById('practice-explanation-box');
    const expText = document.getElementById('practice-explanation-text');
    
    // Show correct answer and any extra explanation notes
    let text = `Đáp án đúng: **${q.answer}**`;
    if (q.explanation) {
        text += `\n\n${q.explanation}`;
    }
    
    expText.innerText = text;
    expBox.classList.remove('hidden');
    
    // Update button text
    document.getElementById('practice-check-btn').innerHTML = '<i class="fa-regular fa-eye-slash"></i> Ẩn giải thích';
}

function togglePracticeExplanation() {
    const expBox = document.getElementById('practice-explanation-box');
    const isHidden = expBox.classList.contains('hidden');
    const q = state.practice.questions[state.practice.currentIndex];
    
    if (isHidden) {
        revealPracticeExplanation(q);
    } else {
        expBox.classList.add('hidden');
        document.getElementById('practice-check-btn').innerHTML = '<i class="fa-regular fa-eye"></i> Hiện đáp án';
    }
}

function recordQuestionAnswer(qId, selectedOpt, isCorrect) {
    // 1. Answer mapping record
    state.userProgress.answeredQuestions[qId] = {
        selected: selectedOpt,
        isCorrect: isCorrect
    };
    
    // 2. Manage wrong list
    if (isCorrect) {
        // Remove from wrong answers list if present
        const idx = state.userProgress.wrongAnswers.indexOf(qId);
        if (idx !== -1) {
            state.userProgress.wrongAnswers.splice(idx, 1);
        }
    } else {
        // Add to wrong answers list if not already there
        if (!state.userProgress.wrongAnswers.includes(qId)) {
            state.userProgress.wrongAnswers.push(qId);
        }
    }
    
    saveProgress();
}

function highlightCorrectOption(containerId, correctAnswerKey) {
    const container = document.getElementById(containerId);
    const options = container.querySelectorAll('.option-item');
    options.forEach(opt => {
        const key = opt.getAttribute('data-key');
        if (correctAnswerKey.includes(key)) {
            opt.classList.add('correct');
        }
    });
}

function toggleBookmarkPractice() {
    const q = state.practice.questions[state.practice.currentIndex];
    const bookmarkBtn = document.getElementById('practice-bookmark-btn');
    const idx = state.userProgress.bookmarks.indexOf(q.id);
    
    if (idx !== -1) {
        // Remove
        state.userProgress.bookmarks.splice(idx, 1);
        bookmarkBtn.classList.remove('active');
        bookmarkBtn.innerHTML = '<i class="fa-regular fa-bookmark"></i>';
    } else {
        // Add
        state.userProgress.bookmarks.push(q.id);
        bookmarkBtn.classList.add('active');
        bookmarkBtn.innerHTML = '<i class="fa-solid fa-bookmark"></i>';
    }
    saveProgress();
}

function initPracticeView() {
    // Prev / Next button bindings
    document.getElementById('practice-prev-btn').addEventListener('click', () => {
        if (state.practice.currentIndex > 0) {
            state.practice.currentIndex--;
            renderPracticeQuestion();
        }
    });
    
    document.getElementById('practice-next-btn').addEventListener('click', () => {
        if (state.practice.currentIndex < state.practice.questions.length - 1) {
            state.practice.currentIndex++;
            renderPracticeQuestion();
        } else {
            alert("Chúc mừng! Bạn đã ôn tập xong toàn bộ câu hỏi trong danh sách này.");
            switchView('dashboard-view');
        }
    });
    
    // Bookmark trigger
    document.getElementById('practice-bookmark-btn').addEventListener('click', toggleBookmarkPractice);
    
    // Check answer toggle
    document.getElementById('practice-check-btn').addEventListener('click', () => {
        // Reveal immediately
        const q = state.practice.questions[state.practice.currentIndex];
        highlightCorrectOption('practice-options-list', q.answer);
        togglePracticeExplanation();
        state.practice.isAnswered = true; // prevent clicks
    });
    
    // Back button
    document.getElementById('practice-back-btn').addEventListener('click', () => {
        switchView('dashboard-view');
    });
}

// ==========================================================================
// Mock Exam Mode Logic
// ==========================================================================
function startExamFromConfig() {
    const size = parseInt(document.getElementById('exam-size').value);
    const durationMins = parseInt(document.getElementById('exam-time').value);
    
    if (!state.questions || state.questions.length === 0) {
        alert("Lỗi dữ liệu câu hỏi.");
        return;
    }
    
    // Pick random N questions
    const shuffled = shuffleArray([...state.questions]);
    const examQs = shuffled.slice(0, size);
    
    // Initialize exam state
    state.exam.questions = examQs;
    state.exam.answers = {};
    state.exam.flagged = [];
    state.exam.activeIndex = 0;
    state.exam.size = size;
    state.exam.totalTime = durationMins * 60;
    state.exam.timeRemaining = durationMins * 60;
    
    // Start countdown timer
    if (state.exam.timerInterval) {
        clearInterval(state.exam.timerInterval);
    }
    state.exam.timerInterval = setInterval(tickExamTimer, 1000);
    
    // Switch view and render
    switchView('exam-view');
    renderExamQuestion();
    renderExamStatusGrid();
    updateExamTimerDisplay();
}

function tickExamTimer() {
    if (state.exam.timeRemaining > 0) {
        state.exam.timeRemaining--;
        updateExamTimerDisplay();
    } else {
        // Time out
        clearInterval(state.exam.timerInterval);
        alert("Hết giờ làm bài! Hệ thống tự động nộp bài thi thử.");
        submitExam();
    }
}

function updateExamTimerDisplay() {
    const mins = Math.floor(state.exam.timeRemaining / 60);
    const secs = state.exam.timeRemaining % 60;
    const formatted = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    
    const timerText = document.getElementById('exam-timer');
    timerText.innerHTML = `<i class="fa-regular fa-clock"></i> ${formatted}`;
    
    // Warning glow for last 2 mins
    if (state.exam.timeRemaining < 120) {
        timerText.style.color = 'var(--accent-pink)';
    } else {
        timerText.style.color = '';
    }
}

function renderExamQuestion() {
    const examState = state.exam;
    const q = examState.questions[examState.activeIndex];
    
    // Update indices
    document.getElementById('exam-q-number').innerText = `Câu hỏi ${examState.activeIndex + 1}/${examState.size}`;
    document.getElementById('exam-q-id').innerText = `ID: #${q.id}`;
    document.getElementById('exam-q-text').innerText = q.question;
    
    // Load options
    const container = document.getElementById('exam-options-list');
    container.innerHTML = '';
    
    const selectedOpt = examState.answers[q.id] || null;
    
    q.options.forEach(opt => {
        const item = document.createElement('div');
        item.className = 'option-item';
        if (selectedOpt === opt.key) {
            item.classList.add('selected');
        }
        item.setAttribute('data-key', opt.key);
        
        item.innerHTML = `
            <div class="option-letter">${opt.key}</div>
            <div class="option-text">${opt.text}</div>
        `;
        
        item.addEventListener('click', () => handleExamSelect(q.id, opt.key, item));
        container.appendChild(item);
    });
    
    // Highlight selected active node in the question grid sidebar
    updateGridActiveHighlight();
}

function handleExamSelect(qId, key, itemElement) {
    const examState = state.exam;
    const container = document.getElementById('exam-options-list');
    
    // Update answers cache
    examState.answers[qId] = key;
    
    // Update selected visual styling
    container.querySelectorAll('.option-item').forEach(el => {
        el.classList.remove('selected');
    });
    itemElement.classList.add('selected');
    
    // Update status grid counts and colors
    renderExamStatusGrid();
}

function renderExamStatusGrid() {
    const examState = state.exam;
    const grid = document.getElementById('exam-question-grid');
    grid.innerHTML = '';
    
    let answeredCount = 0;
    
    for (let idx = 0; idx < examState.size; idx++) {
        const q = examState.questions[idx];
        const btn = document.createElement('button');
        btn.className = 'grid-btn';
        btn.innerText = (idx + 1).toString();
        btn.setAttribute('data-index', idx);
        
        // Stylings
        const isAnswered = !!examState.answers[q.id];
        if (isAnswered) {
            btn.classList.add('answered');
            answeredCount++;
        }
        
        if (examState.activeIndex === idx) {
            btn.classList.add('active');
        }
        
        btn.addEventListener('click', () => {
            examState.activeIndex = idx;
            renderExamQuestion();
        });
        
        grid.appendChild(btn);
    }
    
    // Update count labels
    document.getElementById('exam-progress-count').innerText = `${answeredCount}/${examState.size}`;
}

function updateGridActiveHighlight() {
    const gridBtns = document.querySelectorAll('#exam-question-grid .grid-btn');
    gridBtns.forEach((btn, idx) => {
        if (idx === state.exam.activeIndex) {
            btn.classList.add('active');
        } else {
            btn.classList.remove('active');
        }
    });
}

function submitExam() {
    if (state.exam.timerInterval) {
        clearInterval(state.exam.timerInterval);
    }
    
    const examState = state.exam;
    
    let correctCount = 0;
    let wrongCount = 0;
    let unansweredCount = 0;
    
    // Detailed questions history log list for reviewing
    const reviewDataList = [];
    
    examState.questions.forEach(q => {
        const selected = examState.answers[q.id] || "";
        const isCorrect = selected === q.answer;
        
        if (!selected) {
            unansweredCount++;
            reviewDataList.push({
                question: q,
                selected: null,
                isCorrect: false
            });
            // Record answer as incorrect in general progress (unanswered counts as wrong)
            recordQuestionAnswer(q.id, "", false);
        } else {
            if (isCorrect) {
                correctCount++;
                reviewDataList.push({
                    question: q,
                    selected: selected,
                    isCorrect: true
                });
                recordQuestionAnswer(q.id, selected, true);
            } else {
                wrongCount++;
                reviewDataList.push({
                    question: q,
                    selected: selected,
                    isCorrect: false
                });
                recordQuestionAnswer(q.id, selected, false);
            }
        }
    });
    
    // Calculate final grade out of 10.0
    const rawScore = (correctCount / examState.size) * 10;
    const finalScore = Math.round(rawScore * 10) / 10; // round to 1 decimal place
    
    // Calculate time taken
    const timeTakenSecs = examState.totalTime - examState.timeRemaining;
    const takenMins = Math.floor(timeTakenSecs / 60);
    const takenSecs = timeTakenSecs % 60;
    const timeString = `${takenMins.toString().padStart(2, '0')}:${takenSecs.toString().padStart(2, '0')}`;
    
    // Render Results panel
    document.getElementById('result-score').innerText = finalScore.toFixed(1);
    document.getElementById('result-correct-count').innerText = correctCount;
    document.getElementById('result-wrong-count').innerText = wrongCount;
    document.getElementById('result-unanswered-count').innerText = unansweredCount;
    document.getElementById('result-time-taken').innerText = timeString;
    
    // Show current timestamp
    const now = new Date();
    const dateTimeStr = `Nộp bài lúc: ${now.getDate().toString().padStart(2, '0')}/${(now.getMonth()+1).toString().padStart(2, '0')}/${now.getFullYear()} ${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;
    document.getElementById('result-time-badge', dateTimeStr);
    
    // Render review items (hidden until toggled)
    renderExamReviewList(reviewDataList);
    
    // Performance assessment message config
    const statusTitle = document.getElementById('result-status-title');
    const statusMsg = document.getElementById('result-status-message');
    
    if (finalScore >= 8.0) {
        statusTitle.innerText = "Kết quả xuất sắc! 🎉";
        statusTitle.style.color = 'var(--correct-text)';
        statusMsg.innerText = "Chúc mừng! Bạn đã nắm rất vững kiến thức lý luận Triết học Mác-Lênin.";
        // Trigger confetti visual celebration
        triggerConfettiCelebration();
    } else if (finalScore >= 5.0) {
        statusTitle.innerText = "Đạt yêu cầu! 👍";
        statusTitle.style.color = 'var(--accent-cyan)';
        statusMsg.innerText = "Bạn đã qua môn thi thử, hãy tiếp tục ôn luyện các câu làm sai để hướng tới điểm số cao hơn.";
    } else {
        statusTitle.innerText = "Chưa đạt yêu cầu! ❌";
        statusTitle.style.color = 'var(--incorrect-text)';
        statusMsg.innerText = "Kết quả dưới trung bình. Bạn cần nỗ lực ôn tập lại các nhóm kiến thức cơ bản.";
    }
    
    // Clear display toggle states
    document.getElementById('exam-review-section').classList.add('hidden');
    
    // Switch view
    switchView('exam-result-view');
}

function renderExamReviewList(reviewDataList) {
    const listContainer = document.getElementById('review-questions-list');
    listContainer.innerHTML = '';
    
    reviewDataList.forEach((item, idx) => {
        const q = item.question;
        const card = document.createElement('div');
        card.className = 'review-item-card glass';
        if (item.isCorrect) {
            card.classList.add('correct-card');
        } else {
            card.classList.add('incorrect-card');
        }
        
        // Build Options layout grid
        let optionsHtml = '';
        q.options.forEach(opt => {
            let itemClass = 'static-opt-item';
            // Highlight styling rules
            if (q.answer.includes(opt.key)) {
                itemClass += ' correct';
            }
            optionsHtml += `
                <div class="${itemClass}">
                    <strong>${opt.key}.</strong> ${opt.text}
                </div>
            `;
        });
        
        // Selected badge tag
        let selectedBadgeHtml = '';
        if (item.selected) {
            const isCorrectText = item.isCorrect ? '<i class="fa-solid fa-check text-correct"></i> Đúng' : '<i class="fa-solid fa-xmark text-danger"></i> Sai';
            selectedBadgeHtml = `
                <div class="review-selected-marker">
                    Bạn chọn: <strong>${item.selected}</strong> - ${isCorrectText}
                </div>
            `;
        } else {
            selectedBadgeHtml = `
                <div class="review-selected-marker">
                    <i class="fa-solid fa-circle-minus text-muted"></i> Bạn <strong>bỏ qua</strong> câu hỏi này
                </div>
            `;
        }
        
        card.innerHTML = `
            <div class="static-q-header">
                <span class="review-badge ${item.isCorrect ? 'correct' : 'incorrect'}">
                    Câu ${idx + 1} - ${item.isCorrect ? 'Đúng' : 'Sai'}
                </span>
                <span class="q-id">ID: #${q.id}</span>
            </div>
            
            <h4 class="static-q-text">${q.question}</h4>
            
            <div class="static-options-grid">
                ${optionsHtml}
            </div>
            
            ${selectedBadgeHtml}
            
            ${q.explanation ? `<div class="static-exp-tag"><strong>Giải thích:</strong> ${q.explanation}</div>` : ''}
        `;
        
        listContainer.appendChild(card);
    });
}

function initExamView() {
    // Nav bindings
    document.getElementById('exam-prev-btn').addEventListener('click', () => {
        if (state.exam.activeIndex > 0) {
            state.exam.activeIndex--;
            renderExamQuestion();
        }
    });
    
    document.getElementById('exam-next-btn').addEventListener('click', () => {
        if (state.exam.activeIndex < state.exam.size - 1) {
            state.exam.activeIndex++;
            renderExamQuestion();
        }
    });
    
    // Submit buttons trigger
    document.getElementById('exam-submit-btn').addEventListener('click', () => {
        if (confirm("Bạn có chắc chắn muốn nộp bài thi thử này?")) {
            submitExam();
        }
    });
    
    // Results handlers
    document.getElementById('result-review-btn').addEventListener('click', () => {
        document.getElementById('exam-review-section').classList.toggle('hidden');
        // Scroll slightly down to review area
        document.getElementById('exam-review-section').scrollIntoView({ behavior: 'smooth' });
    });
    
    document.getElementById('result-exit-btn').addEventListener('click', () => {
        switchView('dashboard-view');
    });
}

// ==========================================================================
// Review Mode (Wrong Answers & Bookmarks) Logic
// ==========================================================================
function initReviewView() {
    const tabWrong = document.getElementById('tab-wrong-btn');
    const tabBookmark = document.getElementById('tab-bookmark-btn');
    
    tabWrong.addEventListener('click', () => {
        tabWrong.classList.add('active');
        tabBookmark.classList.remove('active');
        state.reviewTab = 'wrong';
        renderReviewList();
    });
    
    tabBookmark.addEventListener('click', () => {
        tabBookmark.classList.add('active');
        tabWrong.classList.remove('active');
        state.reviewTab = 'bookmark';
        renderReviewList();
    });
}

function renderReviewList() {
    const listContainer = document.getElementById('review-questions-cards');
    const emptyState = document.getElementById('review-empty-state');
    
    listContainer.innerHTML = '';
    
    let targetIds = [];
    if (state.reviewTab === 'wrong') {
        targetIds = state.userProgress.wrongAnswers;
    } else {
        targetIds = state.userProgress.bookmarks;
    }
    
    // Filter questions
    const displayList = state.questions.filter(q => targetIds.includes(q.id));
    
    // Render badges count
    document.getElementById('wrong-count-badge').innerText = state.userProgress.wrongAnswers.length;
    document.getElementById('bookmark-count-badge').innerText = state.userProgress.bookmarks.length;
    
    if (displayList.length === 0) {
        emptyState.classList.remove('hidden');
        listContainer.appendChild(emptyState);
        return;
    } else {
        emptyState.classList.add('hidden');
    }
    
    displayList.forEach(q => {
        const wrapper = document.createElement('div');
        wrapper.className = 'review-card-interactive';
        
        const card = document.createElement('div');
        card.className = 'question-card glass';
        
        // Action buttons inside card (Remove buttons)
        const overlay = document.createElement('div');
        overlay.className = 'card-action-overlay';
        
        if (state.reviewTab === 'wrong') {
            const btnRemove = document.createElement('button');
            btnRemove.className = 'btn-remove-wrong';
            btnRemove.innerHTML = '<i class="fa-solid fa-check"></i> Xóa khỏi danh sách sai';
            btnRemove.addEventListener('click', () => {
                const idx = state.userProgress.wrongAnswers.indexOf(q.id);
                if (idx !== -1) {
                    state.userProgress.wrongAnswers.splice(idx, 1);
                    saveProgress();
                    renderReviewList();
                }
            });
            overlay.appendChild(btnRemove);
        } else {
            const btnRemove = document.createElement('button');
            btnRemove.className = 'btn-remove-wrong';
            btnRemove.style.backgroundColor = 'rgba(236, 72, 153, 0.15)';
            btnRemove.style.color = 'var(--accent-pink)';
            btnRemove.style.borderColor = 'rgba(236, 72, 153, 0.25)';
            btnRemove.innerHTML = '<i class="fa-solid fa-trash"></i> Bỏ lưu';
            btnRemove.addEventListener('click', () => {
                const idx = state.userProgress.bookmarks.indexOf(q.id);
                if (idx !== -1) {
                    state.userProgress.bookmarks.splice(idx, 1);
                    saveProgress();
                    renderReviewList();
                }
            });
            overlay.appendChild(btnRemove);
        }
        
        wrapper.appendChild(overlay);
        
        // Build question markup
        const optionsId = `review-options-list-${q.id}`;
        const expId = `review-exp-box-${q.id}`;
        const expTextId = `review-exp-text-${q.id}`;
        
        card.innerHTML = `
            <div class="q-card-header" style="padding-right: 180px;">
                <span class="q-number">Câu số ${q.id}</span>
                <span class="q-id">ID: #${q.id}</span>
            </div>
            
            <div class="q-text-container">
                <h3 class="q-text">${q.question}</h3>
            </div>
            
            <div class="q-options" id="${optionsId}">
                <!-- Options list rendered dynamically -->
            </div>
            
            <div class="explanation-box glass hidden" id="${expId}">
                <div class="exp-title">
                    <i class="fa-solid fa-circle-info text-cyan"></i>
                    <span>Giải thích & Đáp án:</span>
                </div>
                <p class="exp-content" id="${expTextId}"></p>
            </div>
        `;
        
        wrapper.appendChild(card);
        listContainer.appendChild(wrapper);
        
        // Render options in this card
        const optsContainer = document.getElementById(optionsId);
        let isCardAnswered = false;
        
        q.options.forEach(opt => {
            const optItem = document.createElement('div');
            optItem.className = 'option-item';
            optItem.setAttribute('data-key', opt.key);
            
            optItem.innerHTML = `
                <div class="option-letter">${opt.key}</div>
                <div class="option-text">${opt.text}</div>
            `;
            
            optItem.addEventListener('click', () => {
                if (isCardAnswered) return;
                isCardAnswered = true;
                
                const isCorrect = q.answer.includes(opt.key);
                
                if (isCorrect) {
                    optItem.classList.add('correct');
                    recordQuestionAnswer(q.id, opt.key, true);
                    
                    // If wrong tab is active, flash check to automatically remove this card with delay
                    if (state.reviewTab === 'wrong') {
                        setTimeout(() => {
                            // double check if still wrong (in case they navigated away)
                            const idx = state.userProgress.wrongAnswers.indexOf(q.id);
                            if (idx !== -1) {
                                state.userProgress.wrongAnswers.splice(idx, 1);
                                saveProgress();
                                renderReviewList();
                            }
                        }, 1000);
                    }
                } else {
                    optItem.classList.add('incorrect');
                    recordQuestionAnswer(q.id, opt.key, false);
                    highlightCorrectOption(optionsId, q.answer);
                }
                
                // Show description text
                const expBox = document.getElementById(expId);
                const expText = document.getElementById(expTextId);
                expText.innerText = `Đáp án đúng: **${q.answer}**\n\n${q.explanation || ''}`;
                expBox.classList.remove('hidden');
            });
            
            optsContainer.appendChild(optItem);
        });
    });
}

// ==========================================================================
// Static Search & Browse View Logic
// ==========================================================================
function initSearchView() {
    const inputKeyword = document.getElementById('search-keyword');
    const rangeSelect = document.getElementById('filter-range');
    
    inputKeyword.addEventListener('input', () => {
        state.search.keyword = inputKeyword.value.trim().toLowerCase();
        renderSearchResults();
    });
    
    rangeSelect.addEventListener('change', () => {
        state.search.range = rangeSelect.value;
        renderSearchResults();
    });
}

function renderSearchResults() {
    const listContainer = document.getElementById('search-results-list');
    listContainer.innerHTML = '';
    
    const keyword = state.search.keyword;
    const range = state.search.range;
    
    // 1. Filter by range
    let list = [];
    if (range === 'all') {
        list = [...state.questions];
    } else {
        const parts = range.split('-');
        const start = parseInt(parts[0]);
        const end = parseInt(parts[1]);
        list = state.questions.filter(q => q.id >= start && q.id <= end);
    }
    
    // 2. Filter by keyword
    if (keyword) {
        list = list.filter(q => {
            const matchQ = q.question.toLowerCase().includes(keyword);
            const matchExp = q.explanation && q.explanation.toLowerCase().includes(keyword);
            const matchOpts = q.options.some(o => o.text.toLowerCase().includes(keyword));
            return matchQ || matchExp || matchOpts;
        });
    }
    
    // Update count display label
    document.getElementById('search-results-count').innerText = `Tìm thấy ${list.length}/${state.questions.length} câu hỏi`;
    
    if (list.length === 0) {
        listContainer.innerHTML = `
            <div class="empty-state glass">
                <i class="fa-solid fa-magnifying-glass-minus text-muted"></i>
                <h4>Không tìm thấy câu hỏi phù hợp!</h4>
                <p>Thử nhập từ khóa khác hoặc chuyển sang phạm vi hiển thị khác.</p>
            </div>
        `;
        return;
    }
    
    // Batch render first 100 questions immediately, lazy render the rest on scroll to prevent lag
    let renderedCount = 0;
    const batchSize = 50;
    
    function renderBatch() {
        const limit = Math.min(renderedCount + batchSize, list.length);
        for (let idx = renderedCount; idx < limit; idx++) {
            const q = list[idx];
            const card = document.createElement('div');
            card.className = 'static-q-card glass animate-fade-in';
            
            let optionsHtml = '';
            q.options.forEach(opt => {
                let itemClass = 'static-opt-item';
                if (q.answer.includes(opt.key)) {
                    itemClass += ' correct';
                }
                optionsHtml += `
                    <div class="${itemClass}">
                        <strong>${opt.key}.</strong> ${opt.text}
                    </div>
                `;
            });
            
            card.innerHTML = `
                <div class="static-q-header">
                    <span class="static-q-badge">CÂU SỐ ${q.id}</span>
                    <span class="q-id">Đáp án đúng: <strong style="color:var(--correct-text);">${q.answer}</strong></span>
                </div>
                <h4 class="static-q-text">${q.question}</h4>
                <div class="static-options-grid">
                    ${optionsHtml}
                </div>
                ${q.explanation ? `<div class="static-exp-tag"><strong>Giải thích:</strong> ${q.explanation}</div>` : ''}
            `;
            listContainer.appendChild(card);
        }
        renderedCount = limit;
    }
    
    renderBatch();
    
    // Lazy render on scrolling
    listContainer.addEventListener('scroll', () => {
        // if scrolled to bottom
        if (listContainer.scrollTop + listContainer.clientHeight >= listContainer.scrollHeight - 100) {
            if (renderedCount < list.length) {
                renderBatch();
            }
        }
    });
}

// ==========================================================================
// SV/Canvas Confetti Celebration Module
// ==========================================================================
function triggerConfettiCelebration() {
    const canvas = document.getElementById('confetti-canvas');
    const ctx = canvas.getContext('2d');
    canvas.style.display = 'block';
    
    // Set viewport dimensions
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    
    const colors = [
        '#8b5cf6', // purple
        '#06b6d4', // cyan
        '#ec4899', // pink
        '#10b981', // green
        '#f59e0b'  // amber
    ];
    
    const particles = [];
    const count = 150;
    
    for (let i = 0; i < count; i++) {
        particles.push({
            x: Math.random() * canvas.width,
            y: Math.random() * canvas.height - canvas.height,
            size: Math.random() * 8 + 5,
            color: colors[Math.floor(Math.random() * colors.length)],
            speedX: Math.random() * 4 - 2,
            speedY: Math.random() * 5 + 3,
            rotation: Math.random() * 360,
            rotationSpeed: Math.random() * 10 - 5
        });
    }
    
    let duration = 300; // frames ~ 5 seconds
    let frameId = null;
    
    function animate() {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        
        particles.forEach(p => {
            p.x += p.speedX;
            p.y += p.speedY;
            p.rotation += p.rotationSpeed;
            
            // Re-loop top if fell off bottom
            if (p.y > canvas.height) {
                p.y = -20;
                p.x = Math.random() * canvas.width;
            }
            
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(p.rotation * Math.PI / 180);
            ctx.fillStyle = p.color;
            ctx.fillRect(-p.size/2, -p.size/2, p.size, p.size);
            ctx.restore();
        });
        
        duration--;
        if (duration > 0) {
            frameId = requestAnimationFrame(animate);
        } else {
            // Hide canvas and clear animation
            canvas.style.display = 'none';
            ctx.clearRect(0, 0, canvas.width, canvas.height);
        }
    }
    
    animate();
    
    // Resize handler
    window.addEventListener('resize', () => {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
    });
}

// ==========================================================================
// Helper Utility Functions
// ==========================================================================
function shuffleArray(array) {
    const arr = [...array];
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}
