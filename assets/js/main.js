(function () {
  "use strict";
  document.documentElement.classList.remove("no-js");

  // Sticky header shadow
  var header = document.querySelector(".site-header");
  function onScroll() {
    if (header) header.classList.toggle("scrolled", window.scrollY > 8);
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  // Mobile navigation
  var toggle = document.querySelector(".nav-toggle");
  if (toggle) {
    var nav = document.getElementById("site-nav");
    var compact = window.matchMedia("(max-width: 1180px)");
    function syncMenu() {
      var open = document.body.classList.contains("nav-open");
      nav.inert = compact.matches && !open;
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
      toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    }
    compact.addEventListener("change", function () {
      document.body.classList.remove("nav-open");
      syncMenu();
    });
    syncMenu();
    toggle.addEventListener("click", function () {
      var open = document.body.classList.toggle("nav-open");
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
      syncMenu();
    });
    document.querySelectorAll(".nav a").forEach(function (a) {
      a.addEventListener("click", function () {
        document.body.classList.remove("nav-open");
        toggle.setAttribute("aria-expanded", "false");
        syncMenu();
      });
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && document.body.classList.contains("nav-open")) {
        document.body.classList.remove("nav-open");
        toggle.setAttribute("aria-expanded", "false");
        syncMenu();
        toggle.focus();
      }
    });
  }

  document.querySelectorAll("[data-topic]").forEach(function (link) {
    link.addEventListener("click", function () {
      var topic = document.getElementById("f-topic");
      if (topic) topic.value = link.getAttribute("data-topic");
      var name = document.getElementById("f-name");
      if (name) name.focus({ preventScroll: true });
    });
  });

  // Reveal on scroll + animated counters
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function countUp(el) {
    var target = parseInt(el.getAttribute("data-count"), 10);
    if (isNaN(target)) return;
    if (reduce) { el.textContent = target.toLocaleString(); return; }
    var start = null, dur = 1400;
    function step(ts) {
      if (!start) start = ts;
      var p = Math.min((ts - start) / dur, 1);
      var eased = 1 - Math.pow(1 - p, 3);
      el.textContent = Math.round(target * eased).toLocaleString();
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("in");
        entry.target.querySelectorAll("[data-count]").forEach(countUp);
        if (entry.target.hasAttribute("data-count")) countUp(entry.target);
        io.unobserve(entry.target);
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -40px 0px" });
    document.querySelectorAll(".reveal, .stats-grid").forEach(function (el) { io.observe(el); });
  } else {
    document.querySelectorAll(".reveal").forEach(function (el) { el.classList.add("in"); });
    document.querySelectorAll("[data-count]").forEach(function (el) { el.textContent = el.getAttribute("data-count"); });
  }

  // Program tabs
  document.querySelectorAll("[data-tabs]").forEach(function (group) {
    var tabs = group.querySelectorAll("[role='tab']");
    function select(tab) {
      tabs.forEach(function (t) {
        var on = t === tab;
        t.setAttribute("aria-selected", on ? "true" : "false");
        t.tabIndex = on ? 0 : -1;
        var panel = document.getElementById(t.getAttribute("aria-controls"));
        if (panel) panel.classList.toggle("active", on);
      });
    }
    tabs.forEach(function (tab, i) {
      tab.addEventListener("click", function () { select(tab); });
      tab.addEventListener("keydown", function (e) {
        var next = null;
        if (e.key === "ArrowRight") next = tabs[(i + 1) % tabs.length];
        if (e.key === "ArrowLeft") next = tabs[(i - 1 + tabs.length) % tabs.length];
        if (e.key === "Home") next = tabs[0];
        if (e.key === "End") next = tabs[tabs.length - 1];
        if (next) { e.preventDefault(); select(next); next.focus(); }
      });
    });
  });

  // Gallery lightbox
  var items = Array.prototype.slice.call(document.querySelectorAll("[data-lightbox]"));
  if (items.length) {
    var lb = document.createElement("div");
    lb.className = "lightbox";
    lb.setAttribute("role", "dialog");
    lb.setAttribute("aria-modal", "true");
    lb.setAttribute("aria-label", "Photo viewer");
    lb.innerHTML =
      '<button class="lb-btn lb-close" aria-label="Close">&times;</button>' +
      '<button class="lb-btn lb-prev" aria-label="Previous photo">&#8249;</button>' +
      '<figure><picture><source type="image/webp" sizes="100vw"><img alt=""></picture><figcaption></figcaption></figure>' +
      '<button class="lb-btn lb-next" aria-label="Next photo">&#8250;</button>';
    document.body.appendChild(lb);
    var img = lb.querySelector("img"), webp = lb.querySelector("source"), cap = lb.querySelector("figcaption"), idx = 0, lastFocus = null;

    function show(i) {
      idx = (i + items.length) % items.length;
      var it = items[idx];
      webp.srcset = it.getAttribute("data-lightbox-webp") || "";
      img.src = it.getAttribute("data-lightbox");
      img.alt = it.getAttribute("data-alt") || "";
      cap.textContent = it.getAttribute("data-caption") || "";
    }
    function open(i) {
      lastFocus = document.activeElement;
      show(i);
      lb.classList.add("open");
      document.body.style.overflow = "hidden";
      lb.querySelector(".lb-close").focus();
    }
    function close() {
      lb.classList.remove("open");
      document.body.style.overflow = "";
      if (lastFocus) lastFocus.focus();
    }
    items.forEach(function (it, i) { it.addEventListener("click", function () { open(i); }); });
    lb.querySelector(".lb-close").addEventListener("click", close);
    lb.querySelector(".lb-prev").addEventListener("click", function () { show(idx - 1); });
    lb.querySelector(".lb-next").addEventListener("click", function () { show(idx + 1); });
    lb.addEventListener("click", function (e) { if (e.target === lb) close(); });
    document.addEventListener("keydown", function (e) {
      if (!lb.classList.contains("open")) return;
      if (e.key === "Tab") {
        var buttons = lb.querySelectorAll("button");
        if (e.shiftKey && document.activeElement === buttons[0]) {
          e.preventDefault(); buttons[buttons.length - 1].focus();
        } else if (!e.shiftKey && document.activeElement === buttons[buttons.length - 1]) {
          e.preventDefault(); buttons[0].focus();
        }
      }
      if (e.key === "Escape") close();
      if (e.key === "ArrowLeft") show(idx - 1);
      if (e.key === "ArrowRight") show(idx + 1);
    });
  }

  // Contact form: deliver through FormSubmit (the site is static, so there is no server of our own).
  // If that fails, offer the visitor a prepared email or WhatsApp message instead.
  var form = document.querySelector("form#contact-form");
  if (form) {
    var to = form.getAttribute("data-to");
    var note = form.querySelector(".form-status");
    var submit = form.querySelector("button[type='submit']");
    var submitLabel = submit.innerHTML;
    var fields = Array.prototype.slice.call(form.querySelectorAll("input[required], textarea[required], input[type=email]"));
    var labels = { "f-name": "your name", "f-email": "your email address", "f-msg": "a message" };

    // Inline validation messages (instead of the browser's pop-ups)
    function problem(f) {
      if (f.validity.valueMissing) return "Please enter " + (labels[f.id] || "this field") + ".";
      if (f.validity.typeMismatch) return "Please enter a valid email address, like name@example.com.";
      if (f.validity.tooLong) return "Please shorten this to " + f.maxLength + " characters.";
      return "";
    }
    function showProblem(f, msg) {
      var id = f.id + "-error";
      var err = document.getElementById(id);
      var described = (f.getAttribute("aria-describedby") || "").split(" ").filter(function (x) { return x && x !== id; });
      if (msg) {
        if (!err) {
          err = document.createElement("p");
          err.className = "field-error";
          err.id = id;
          f.insertAdjacentElement("afterend", err);
        }
        err.textContent = msg;
        f.setAttribute("aria-invalid", "true");
        described.unshift(id);
      } else {
        if (err) err.remove();
        f.removeAttribute("aria-invalid");
      }
      if (described.length) f.setAttribute("aria-describedby", described.join(" "));
      else f.removeAttribute("aria-describedby");
    }
    function validate() {
      var first = null;
      fields.forEach(function (f) {
        var msg = problem(f);
        showProblem(f, msg);
        if (msg && !first) first = f;
      });
      if (first) first.focus();
      return !first;
    }
    fields.forEach(function (f) {
      f.addEventListener("input", function () { if (f.getAttribute("aria-invalid")) showProblem(f, problem(f)); });
    });

    // Character counter for the message
    var msgBox = document.getElementById("f-msg");
    var msgCount = document.getElementById("f-msg-count");
    if (msgBox && msgCount) {
      msgBox.addEventListener("input", function () {
        var n = msgBox.value.length;
        msgCount.textContent = n ? n.toLocaleString() + " / " + msgBox.maxLength.toLocaleString() + " characters" : "Up to " + msgBox.maxLength.toLocaleString() + " characters";
      });
    }

    // Preselect the topic from links such as contact.html?topic=Volunteering
    var wanted = new URLSearchParams(window.location.search).get("topic");
    var topicSelect = document.getElementById("f-topic");
    if (wanted && topicSelect) {
      Array.prototype.forEach.call(topicSelect.options, function (o) {
        if (o.text.toLowerCase() === wanted.toLowerCase()) topicSelect.value = o.value;
      });
    }
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!validate()) return;
      var d = new FormData(form);
      if (d.get("_honey")) return;
      var subject = "[" + d.get("topic") + "] Message from " + d.get("name");
      var body =
        d.get("message") + "\n\n" +
        "— " + d.get("name") + "\n" +
        (d.get("phone") ? "Phone: " + d.get("phone") + "\n" : "") +
        "Email: " + d.get("email");

      function failed() {
        note.innerHTML = "";
        note.appendChild(document.createTextNode("We couldn't send your message just now. Please "));
        var mail = document.createElement("a");
        mail.href = "mailto:" + to + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
        mail.textContent = "send it by email";
        note.appendChild(mail);
        note.appendChild(document.createTextNode(" or "));
        var wa = document.createElement("a");
        wa.href = "https://wa.me/231888901848?text=" + encodeURIComponent(subject + "\n\n" + body);
        wa.target = "_blank";
        wa.rel = "noopener";
        wa.textContent = "on WhatsApp";
        note.appendChild(wa);
        note.appendChild(document.createTextNode("."));
      }

      submit.disabled = true;
      submit.textContent = "Sending…";
      note.textContent = "";
      fetch("https://formsubmit.co/ajax/" + to, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify({
          name: d.get("name"),
          email: d.get("email"),
          phone: d.get("phone"),
          topic: d.get("topic"),
          message: d.get("message"),
          _subject: subject,
          _replyto: d.get("email"),
          _template: "table"
        })
      })
        .then(function (r) { return r.json().then(function (j) { return r.ok && String(j.success) === "true"; }); })
        .then(function (ok) {
          if (!ok) return failed();
          form.reset();
          if (msgCount) msgCount.textContent = "Up to " + msgBox.maxLength.toLocaleString() + " characters";
          note.textContent = "Thank you, your message has been sent. We'll reply as soon as we can.";
        })
        .catch(failed)
        .then(function () {
          submit.disabled = false;
          submit.innerHTML = submitLabel;
        });
    });
  }

  // Offline support: keep visited pages available on slow or patchy connections
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("sw.js").catch(function () {});
    });
  }

  // Footer year
  document.querySelectorAll("[data-year]").forEach(function (el) { el.textContent = new Date().getFullYear(); });
})();

(function () {
  "use strict";

  // Hide the header while scrolling down on phones; bring it back on scroll up
  var header = document.querySelector(".site-header");
  var lastY = window.scrollY, ticking = false;
  var phone = window.matchMedia("(max-width: 760px)");
  window.addEventListener("scroll", function () {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(function () {
      var y = window.scrollY;
      if (header) header.classList.toggle("hide", phone.matches && !document.body.classList.contains("nav-open") && !header.contains(document.activeElement) && y > lastY && y > 240);
      lastY = y;
      ticking = false;
    });
  }, { passive: true });

  // Position dots under swipeable card rows
  document.querySelectorAll(".grid.swipe").forEach(function (row) {
    var cards = row.children;
    var dots = document.createElement("div");
    dots.className = "swipe-dots";
    dots.setAttribute("aria-hidden", "true");
    for (var i = 0; i < cards.length; i++) dots.appendChild(document.createElement("span"));
    row.parentNode.insertBefore(dots, row.nextSibling);
    function update() {
      var w = cards[0] ? cards[0].getBoundingClientRect().width + 14 : 1;
      var idx = Math.round(row.scrollLeft / w);
      for (var j = 0; j < dots.children.length; j++) dots.children[j].classList.toggle("on", j === idx);
    }
    // Make the row keyboard-scrollable only while it actually scrolls (phones)
    function focusable() {
      if (row.scrollWidth > row.clientWidth + 1) row.setAttribute("tabindex", "0");
      else row.removeAttribute("tabindex");
    }
    row.setAttribute("aria-label", "Swipe for more");
    row.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", focusable);
    update();
    focusable();
  });

  // FAQ search: filter questions and answers as you type
  var faqQ = document.getElementById("faq-q");
  if (faqQ) {
    var faqItems = Array.prototype.slice.call(document.querySelectorAll(".faq-group details"));
    var faqCount = document.getElementById("faq-count");
    var faqEmpty = document.querySelector(".faq-empty");
    var faqInitial = new URLSearchParams(window.location.search).get("q");
    faqQ.addEventListener("input", function () {
      var words = faqQ.value.toLowerCase().split(/\s+/).filter(Boolean);
      var shown = 0;
      faqItems.forEach(function (d) {
        var text = d.textContent.toLowerCase();
        var match = words.every(function (w) { return text.indexOf(w) !== -1; });
        d.hidden = !match;
        if (match) shown++;
        // Open the answers when the search narrows things down to a few
        d.open = words.length > 0 && match && shown <= 3 ? true : (words.length ? false : d.open);
      });
      document.querySelectorAll(".faq-group").forEach(function (g) {
        g.hidden = !g.querySelector("details:not([hidden])");
      });
      faqEmpty.hidden = !words.length || shown > 0;
      faqCount.textContent = words.length ? shown + (shown === 1 ? " question matches" : " questions match") : "";
    });
    if (faqInitial) { faqQ.value = faqInitial; faqQ.dispatchEvent(new Event("input")); }
  }

  // News: filter stories by topic
  var newsFilters = document.querySelectorAll(".news-filter");
  if (newsFilters.length) {
    var newsItems = document.querySelectorAll(".news-item");
    var newsCount = document.querySelector(".news-count");
    Array.prototype.forEach.call(newsFilters, function (btn) {
      btn.addEventListener("click", function () {
        var cat = btn.getAttribute("data-filter");
        var shown = 0;
        Array.prototype.forEach.call(newsFilters, function (b) { b.setAttribute("aria-pressed", b === btn ? "true" : "false"); });
        Array.prototype.forEach.call(newsItems, function (item) {
          var match = cat === "all" || item.getAttribute("data-category") === cat;
          item.hidden = !match;
          if (match) shown++;
        });
        newsCount.textContent = cat === "all" ? "" : shown + (shown === 1 ? " story" : " stories") + " about " + btn.textContent;
      });
    });
  }

  // Site search (search.html): ranks pages, courses and FAQ answers from a prebuilt index
  var searchBox = document.getElementById("search-q");
  var searchList = document.getElementById("search-results");
  if (searchBox && searchList) {
    var searchStatus = document.getElementById("search-status");
    var searchIndex = null;
    var fold = function (s) { return (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); };
    var LABELS = { page: "Page", course: "Course", faq: "Question", book: "Book" };

    function highlight(el, str, words) {
      var parts = words.map(function (w) { return w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }).filter(Boolean);
      if (!parts.length) { el.textContent = str; return; }
      var re = new RegExp("(" + parts.join("|") + ")", "gi");
      str.split(re).forEach(function (piece, i) {
        if (i % 2) { var m = document.createElement("mark"); m.textContent = piece; el.appendChild(m); }
        else if (piece) el.appendChild(document.createTextNode(piece));
      });
    }
    function snippet(entry, words) {
      var source = entry.description || "";
      var body = entry.text || "";
      var folded = fold(body);
      for (var i = 0; i < words.length; i++) {
        if (fold(source).indexOf(words[i]) !== -1) return source;
        var at = folded.indexOf(words[i]);
        if (at !== -1) {
          var start = Math.max(0, at - 70);
          return (start ? "\u2026" : "") + body.slice(start, start + 200).trim() + "\u2026";
        }
      }
      return source;
    }
    function rank(query) {
      var words = fold(query).split(/[^a-z0-9$]+/).filter(Boolean);
      if (!words.length) return { words: words, hits: [] };
      var hits = [];
      searchIndex.entries.forEach(function (e) {
        var title = fold(e.title), heads = fold(e.headings.join(" ")), desc = fold(e.description), body = fold(e.text);
        var score = 0;
        for (var i = 0; i < words.length; i++) {
          var w = words[i], s = 0;
          if (title.indexOf(w) !== -1) s += title.indexOf(w) === 0 ? 15 : 10;
          if (heads.indexOf(w) !== -1) s += 4;
          if (desc.indexOf(w) !== -1) s += 3;
          if (body.indexOf(w) !== -1) s += 1;
          if (!s) return; // every word must appear somewhere
          score += s;
        }
        hits.push({ e: e, score: score });
      });
      hits.sort(function (a, b) { return b.score - a.score; });
      return { words: words, hits: hits.slice(0, 25) };
    }
    function show(query) {
      searchList.innerHTML = "";
      var q = query.trim();
      if (!q) { searchStatus.textContent = "Type a word or two to search the site."; return; }
      var result = rank(q);
      if (!result.hits.length) {
        searchStatus.textContent = "No results for \u201c" + q + "\u201d. Try another word, or browse the popular links below.";
        return;
      }
      searchStatus.textContent = result.hits.length + (result.hits.length === 1 ? " result" : " results") + " for \u201c" + q + "\u201d";
      result.hits.forEach(function (h) {
        var li = document.createElement("li");
        var a = document.createElement("a");
        a.href = h.e.url;
        highlight(a, h.e.title, result.words);
        var type = document.createElement("span");
        type.className = "search-type";
        type.textContent = LABELS[h.e.type] || "";
        var p = document.createElement("p");
        highlight(p, snippet(h.e, result.words), result.words);
        li.appendChild(a); li.appendChild(type); li.appendChild(p);
        searchList.appendChild(li);
      });
    }
    var initial = new URLSearchParams(window.location.search).get("q") || "";
    searchBox.value = initial;
    searchStatus.textContent = "Loading search\u2026";
    fetch("assets/search-index.json")
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (data) {
        searchIndex = data;
        show(searchBox.value);
        var timer;
        searchBox.addEventListener("input", function () {
          clearTimeout(timer);
          timer = setTimeout(function () {
            show(searchBox.value);
            var url = new URL(window.location.href);
            if (searchBox.value.trim()) url.searchParams.set("q", searchBox.value.trim()); else url.searchParams.delete("q");
            history.replaceState(null, "", url);
          }, 120);
        });
      })
      .catch(function () {
        searchStatus.textContent = "Search couldn't load. Check your connection, or browse the popular links below.";
      });
    searchBox.form.addEventListener("submit", function (e) {
      if (searchIndex) { e.preventDefault(); show(searchBox.value); }
    });
    if (!initial) searchBox.focus();
  }

  // Print every FAQ answer, then put the page back as it was
  var printOpened = [];
  window.addEventListener("beforeprint", function () {
    printOpened = Array.prototype.filter.call(document.querySelectorAll(".faq details:not([open])"), function (d) { d.open = true; return true; });
  });
  window.addEventListener("afterprint", function () {
    printOpened.forEach(function (d) { d.open = false; });
    printOpened = [];
  });

  // TIME Assistant: the chat code and answers download only when a visitor first opens it
  var chatButton = document.querySelector(".chat-launcher");
  function withAssistant(use) {
    if (window.TIMEAssistant) { use(window.TIMEAssistant); return; }
    if (chatButton.getAttribute("aria-busy")) return;
    chatButton.setAttribute("aria-busy", "true");
    var fail = function () { window.location.href = "contact"; };
    var script = document.createElement("script");
    script.src = chatButton.getAttribute("data-assistant");
    script.onload = function () {
      Promise.resolve(use(window.TIMEAssistant)).catch(fail).then(function () { chatButton.removeAttribute("aria-busy"); });
    };
    script.onerror = fail;
    document.body.appendChild(script);
  }
  if (chatButton) {
    chatButton.addEventListener("click", function () {
      withAssistant(function (a) { return a.open(chatButton); });
    });
    // "Ask TIME about this course" and similar buttons put their question to the assistant.
    document.addEventListener("click", function (e) {
      var btn = e.target.closest && e.target.closest("[data-ask]");
      if (!btn) return;
      withAssistant(function (a) { return a.askAbout(btn.getAttribute("data-ask"), chatButton); });
    });
  }

  // Course page: with a #course-id, show just that course; otherwise the list, 8 courses a page
  // (course.html?page=2), with Previous, Next and page numbers. Without JavaScript every course shows.
  var coursePage = document.getElementById("course-page");
  if (coursePage) {
    var PER_PAGE = 8;
    var cards = Array.prototype.slice.call(coursePage.querySelectorAll(".course-detail"));
    var schoolBlocks = coursePage.querySelectorAll(".course-school");
    var pageCount = Math.ceil(cards.length / PER_PAGE);
    var pageStatus = document.createElement("p");
    pageStatus.className = "course-pages-status";
    pageStatus.setAttribute("role", "status");
    var pageNav = document.createElement("nav");
    pageNav.className = "course-pages";
    pageNav.setAttribute("aria-label", "Pages of courses");
    coursePage.insertBefore(pageStatus, schoolBlocks[0] || null);
    var lastSchool = schoolBlocks[schoolBlocks.length - 1];
    if (lastSchool) lastSchool.after(pageNav); else coursePage.appendChild(pageNav);
    var currentPage = function () {
      var n = parseInt(new URLSearchParams(location.search).get("page"), 10);
      return isFinite(n) ? Math.min(Math.max(n, 1), pageCount) : 1;
    };
    // Every page number when there are few; otherwise the first, the last and those around this one.
    var pageNumbers = function (p) {
      var out = [], last = 0;
      for (var n = 1; n <= pageCount; n++) {
        if (pageCount > 7 && n !== 1 && n !== pageCount && Math.abs(n - p) > 1) continue;
        if (n - last > 1) out.push(0);
        out.push(n);
        last = n;
      }
      return out;
    };
    var pageHref = function (n) { return "course" + (n > 1 ? "?page=" + n : ""); };
    var pageLink = function (n, label, rel) {
      return '<a class="btn btn-ghost" href="' + pageHref(n) + '" data-page="' + n + '"' + (rel ? ' rel="' + rel + '"' : "") + ">" + label + "</a>";
    };
    var showPage = function (scroll) {
      var single = coursePage.classList.contains("single");
      pageStatus.hidden = pageNav.hidden = single || pageCount < 2;
      if (single || pageCount < 2) {
        cards.forEach(function (c) { c.classList.remove("off-page"); });
        schoolBlocks.forEach(function (s) { s.classList.remove("off-page"); });
        return;
      }
      var p = currentPage(), from = (p - 1) * PER_PAGE, to = Math.min(p * PER_PAGE, cards.length);
      cards.forEach(function (c, i) {
        var off = i < from || i >= to;
        c.classList.toggle("off-page", off);
        if (!off) c.classList.add("in");
      });
      schoolBlocks.forEach(function (s) { s.classList.toggle("off-page", !s.querySelector(".course-detail:not(.off-page)")); });
      pageStatus.textContent = "Showing " + (from + 1) + "–" + to + " of " + cards.length + " courses. Page " + p + " of " + pageCount + ".";
      pageNav.innerHTML =
        (p > 1 ? pageLink(p - 1, "← Previous", "prev") : '<span class="btn btn-ghost" aria-disabled="true">← Previous</span>') +
        "<ol>" + pageNumbers(p).map(function (n) {
          if (!n) return '<li><span class="gap">…</span></li>';
          return n === p ? '<li><span class="now" aria-current="page">' + n + "</span></li>"
            : '<li><a href="' + pageHref(n) + '" data-page="' + n + '" aria-label="Page ' + n + '">' + n + "</a></li>";
        }).join("") + "</ol>" +
        (p < pageCount ? pageLink(p + 1, "Next →", "next") : '<span class="btn btn-ghost" aria-disabled="true">Next →</span>');
      if (scroll) {
        var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        pageStatus.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
      }
    };
    // Changing page needs no new download: the address changes and the list is redrawn.
    pageNav.addEventListener("click", function (e) {
      var a = e.target.closest && e.target.closest("a[data-page]");
      if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault();
      history.pushState(null, "", a.getAttribute("href"));
      showPage(true);
    });
    window.addEventListener("popstate", function () { showPage(false); });
    var allTitle = document.title;
    var intro = document.getElementById("course-intro");
    var allIntro = intro.textContent;
    var showCourse = function () {
      var id = decodeURIComponent(location.hash.slice(1));
      var one = id && document.getElementById(id);
      if (one && !one.classList.contains("course-detail")) one = null;
      coursePage.classList.toggle("single", !!one);
      coursePage.querySelectorAll(".course-detail").forEach(function (a) { a.classList.toggle("current", a === one); });
      coursePage.querySelectorAll(".course-school").forEach(function (s) { s.classList.toggle("current", !!one && s.contains(one)); });
      coursePage.querySelector(".course-back").hidden = !one;
      var name = one && one.querySelector("h2").textContent;
      document.title = one ? name + " | TIME Inc. Liberia" : allTitle;
      document.getElementById("course-title").textContent = one ? name : "Courses: fees, dates and how to apply";
      intro.textContent = one ? one.querySelector(".eyebrow").textContent : allIntro;
      if (one) { one.classList.add("in"); window.scrollTo(0, 0); }
      showPage(false);
    };
    window.addEventListener("hashchange", showCourse);
    showCourse();
  }

  // Countdown to a deadline (Fees & Admissions hero). The date stays visible without JavaScript.
  document.querySelectorAll("[data-countdown]").forEach(function (box) {
    var end = Date.parse(box.getAttribute("data-countdown"));
    if (isNaN(end)) return;
    var opens = Date.parse(box.getAttribute("data-countdown-opens")) || 0;
    var caption = box.parentNode.querySelector(".adh-card-label");
    var parts = [["days", "day"], ["hours", "hour"], ["minutes", "minute"]].map(function (u) {
      var cell = document.createElement("span"), num = document.createElement("strong"), label = document.createElement("small");
      cell.className = "adh-cd-unit";
      cell.appendChild(num); cell.appendChild(label);
      return { num: num, label: label, names: u, cell: cell };
    });
    function tick() {
      var opening = opens - Date.now() > 0;
      if (caption) caption.textContent = opening ? "Registration opens in" : "Registration closes in";
      var left = (opening ? opens : end) - Date.now();
      if (left <= 0) { box.textContent = "Registration for this intake has closed. Ask admissions about the next intake."; return false; }
      var values = [Math.floor(left / 864e5), Math.floor(left / 36e5) % 24, Math.floor(left / 6e4) % 60];
      parts.forEach(function (p, i) { p.num.textContent = values[i]; p.label.textContent = values[i] === 1 ? p.names[1] : p.names[0]; });
      return true;
    }
    box.textContent = "";
    parts.forEach(function (p) { box.appendChild(p.cell); });
    if (tick()) var timer = setInterval(function () { if (!tick()) clearInterval(timer); }, 30000);
  });

  // Reading progress bar and a back-to-top button
  var progress = document.createElement("div");
  progress.className = "scroll-progress";
  progress.setAttribute("aria-hidden", "true");
  var toTop = document.createElement("button");
  toTop.type = "button";
  toTop.className = "to-top";
  toTop.setAttribute("aria-label", "Back to top");
  toTop.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';
  document.body.appendChild(progress);
  document.body.appendChild(toTop);
  var progressTick = false;
  function updateProgress() {
    var max = document.documentElement.scrollHeight - window.innerHeight;
    progress.style.transform = "scaleX(" + (max > 0 ? Math.min(1, window.scrollY / max) : 0) + ")";
    toTop.classList.toggle("show", window.scrollY > 900);
    progressTick = false;
  }
  window.addEventListener("scroll", function () { if (!progressTick) { progressTick = true; requestAnimationFrame(updateProgress); } }, { passive: true });
  updateProgress();
  toTop.addEventListener("click", function () {
    var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
    var skip = document.querySelector(".skip-link");
    if (skip) skip.focus({ preventScroll: true });
  });

  // "On this page" links highlight the section in view
  var pageLinks = document.querySelector(".page-links .wrap");
  if (pageLinks && "IntersectionObserver" in window) {
    var spyLinks = Array.prototype.filter.call(pageLinks.querySelectorAll('a[href^="#"]'), function (a) { return document.getElementById(a.getAttribute("href").slice(1)); });
    var spy = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        spyLinks.forEach(function (a) {
          var on = a.getAttribute("href") === "#" + entry.target.id;
          if (on) {
            a.setAttribute("aria-current", "location");
            var left = a.offsetLeft - pageLinks.clientWidth / 2 + a.clientWidth / 2;
            if (pageLinks.scrollWidth > pageLinks.clientWidth) pageLinks.scrollTo({ left: left, behavior: "smooth" });
          } else a.removeAttribute("aria-current");
        });
      });
    }, { rootMargin: "-40% 0px -55% 0px" });
    spyLinks.forEach(function (a) { spy.observe(document.getElementById(a.getAttribute("href").slice(1))); });
  }

  // Cards: a soft spotlight follows the pointer (mouse only)
  if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
    document.addEventListener("pointermove", function (e) {
      var card = e.target.closest && e.target.closest(".card, .img-card, .step, .way");
      if (!card) return;
      var r = card.getBoundingClientRect();
      card.style.setProperty("--mx", (e.clientX - r.left) + "px");
      card.style.setProperty("--my", (e.clientY - r.top) + "px");
    }, { passive: true });
  }

  // Programs page: each program shows its courses 8 at a time, with Previous, Next and page numbers.
  // A search pages through the matching courses. Without JavaScript every course shows.
  var PANEL_PAGE = 8;
  var pagePanel = function (panel, page) {
    var list = panel.querySelector(".course-list, .school-courses > ul");
    if (!list) return;
    var items = Array.prototype.slice.call(list.querySelectorAll("li")).filter(function (li) { return !li.classList.contains("hidden"); });
    var pages = Math.max(1, Math.ceil(items.length / PANEL_PAGE));
    page = Math.min(Math.max(page || 1, 1), pages);
    panel.dataset.page = page;
    list.querySelectorAll("li").forEach(function (li) { li.classList.remove("off-page"); });
    items.forEach(function (li, i) { li.classList.toggle("off-page", i < (page - 1) * PANEL_PAGE || i >= page * PANEL_PAGE); });
    var nav = panel.querySelector(".course-pages");
    if (pages < 2) { if (nav) nav.hidden = true; return; }
    if (!nav) {
      nav = document.createElement("nav");
      nav.className = "course-pages in-panel";
      nav.setAttribute("aria-label", "Pages of courses");
      list.after(nav);
      nav.addEventListener("click", function (e) {
        var b = e.target.closest && e.target.closest("button[data-page]");
        if (!b) return;
        pagePanel(panel, +b.getAttribute("data-page"));
        var now = nav.querySelector('[aria-current="page"]');
        if (now) now.focus();
        var top = list.getBoundingClientRect().top;
        if (top < 80) window.scrollBy({ top: top - 100, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      });
    }
    nav.hidden = false;
    var from = (page - 1) * PANEL_PAGE + 1, to = Math.min(page * PANEL_PAGE, items.length);
    var btn = function (n, label, extra) { return '<button type="button" class="btn btn-ghost" data-page="' + n + '"' + (extra || "") + ">" + label + "</button>"; };
    var nums = "";
    for (var n = 1; n <= pages; n++) {
      nums += n === page ? '<li><button type="button" class="now" data-page="' + n + '" aria-current="page" aria-label="Page ' + n + ', showing courses ' + from + " to " + to + " of " + items.length + '">' + n + "</button></li>"
        : '<li><button type="button" data-page="' + n + '" aria-label="Page ' + n + '">' + n + "</button></li>";
    }
    nav.innerHTML =
      (page > 1 ? btn(page - 1, "← Previous") : '<span class="btn btn-ghost" aria-disabled="true">← Previous</span>') +
      '<ol>' + nums + "</ol>" +
      (page < pages ? btn(page + 1, "Next →") : '<span class="btn btn-ghost" aria-disabled="true">Next →</span>') +
      '<p class="course-pages-note">Showing ' + from + "–" + to + " of " + items.length + " courses</p>";
  };
  document.querySelectorAll(".program-panel, .school-courses").forEach(function (panel) { pagePanel(panel, 1); });

  // Live search across every course on the Programs page
  var q = document.getElementById("course-q");
  var tabs = document.getElementById("course-tabs");
  if (q && tabs) {
    var count = document.querySelector(".course-count");
    var empty = document.createElement("p");
    empty.className = "course-empty";
    empty.textContent = "No course matches that search. Try another word, or contact us and ask.";
    tabs.appendChild(empty);
    q.addEventListener("input", function () {
      var term = q.value.trim();
      var total = 0;
      tabs.classList.toggle("searching", !!term);
      tabs.querySelectorAll(".program-panel").forEach(function (panel) {
        var hits = 0;
        panel.querySelectorAll(".course-list li").forEach(function (li) {
          var match = !term || li.textContent.toLowerCase().includes(term.toLowerCase());
          li.classList.toggle("hidden", !match);
          if (match) hits++;
        });
        panel.classList.toggle("no-match", !!term && hits === 0);
        pagePanel(panel, 1);
        total += hits;
      });
      tabs.classList.toggle("nothing", !!term && total === 0);
      if (count) count.textContent = term ? total + (total === 1 ? " course" : " courses") : "";
    });
  }
})();

// The intake banner goes once registration has ended (Liberia keeps UTC).
(() => {
  const banner = document.querySelector('.graduation-announcement');
  const ends = banner && [...banner.querySelectorAll('time')].pop();
  if (ends && Date.now() > Date.parse(`${ends.getAttribute('datetime')}T23:59:59Z`)) banner.remove();
})();
