/* Book Bank: small, local-only interactions for the static website preview. */
(() => {
  'use strict';

  const STORAGE = {
    accounts: 'bookbank.accounts.v1',
    session: 'bookbank.session.v1',
    requests: 'bookbank.requests.v1',
    donations: 'bookbank.donations.v1'
  };
  const encoder = new TextEncoder();
  const rounds = 120000;

  document.querySelectorAll('[data-current-year]').forEach((node) => {
    node.textContent = String(new Date().getFullYear());
  });

  const header = document.querySelector('.site-header');
  const menuButton = document.querySelector('.menu-toggle');
  if (header && menuButton) {
    menuButton.addEventListener('click', () => {
      const isOpen = header.classList.toggle('is-menu-open');
      menuButton.setAttribute('aria-expanded', String(isOpen));
      menuButton.setAttribute('aria-label', isOpen ? 'Close navigation' : 'Open navigation');
    });
    header.querySelectorAll('.main-nav a').forEach((link) => {
      link.addEventListener('click', () => {
        header.classList.remove('is-menu-open');
        menuButton.setAttribute('aria-expanded', 'false');
        menuButton.setAttribute('aria-label', 'Open navigation');
      });
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        header.classList.remove('is-menu-open');
        menuButton.setAttribute('aria-expanded', 'false');
        menuButton.setAttribute('aria-label', 'Open navigation');
      }
    });
  }

  function readStore(key, fallback) {
    try {
      const value = localStorage.getItem(key);
      return value === null ? fallback : JSON.parse(value);
    } catch (error) {
      return fallback;
    }
  }

  function writeStore(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (error) {
      return false;
    }
  }

  function refreshHeaderSession() {
    const session = readStore(STORAGE.session, null);
    if (!session || !session.name) return;
    const firstName = String(session.name).trim().split(/\s+/)[0];
    document.querySelectorAll('.header-actions .text-link').forEach((link) => {
      if (!/log in/i.test(link.textContent)) return;
      link.textContent = `Hi, ${firstName}`;
      link.href = 'home.html';
      link.title = 'Click to sign out of this local demo account';
      link.setAttribute('aria-label', `Signed in as ${firstName}. Click to sign out.`);
      link.addEventListener('click', (event) => {
        event.preventDefault();
        try { localStorage.removeItem(STORAGE.session); } catch (error) { /* local storage may be unavailable */ }
        link.textContent = 'Log in';
        link.href = 'login.html';
        link.removeAttribute('title');
        link.setAttribute('aria-label', 'Log in');
        showToast('You’re signed out of this browser preview.');
      }, { once: true });
    });
  }
  refreshHeaderSession();

  function showToast(message, isError = false) {
    const region = document.getElementById('toast-region');
    if (!region) return;
    const toast = document.createElement('div');
    toast.className = `toast-message${isError ? ' is-error' : ''}`;
    toast.textContent = message;
    region.appendChild(toast);
    window.setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(6px)';
      window.setTimeout(() => toast.remove(), 220);
    }, 3800);
  }

  function showFeedback(element, message, isError = false) {
    if (!element) return;
    element.replaceChildren(document.createTextNode(message));
    element.classList.toggle('is-error', isError);
    element.hidden = false;
  }

  function showFeedbackWithLink(element, message, href, linkLabel, isError = false) {
    if (!element) return;
    const link = document.createElement('a');
    link.href = href;
    link.textContent = linkLabel;
    element.replaceChildren(document.createTextNode(`${message} `), link);
    element.classList.toggle('is-error', isError);
    element.hidden = false;
  }

  function bytesToHex(bytes) {
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  }

  function hexToBytes(hex) {
    const output = new Uint8Array(hex.length / 2);
    for (let i = 0; i < output.length; i += 1) output[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    return output;
  }

  async function hashPassword(password, salt) {
    if (!window.crypto || !window.crypto.subtle) {
      throw new Error('Secure password hashing is unavailable in this browser. Open the site in a modern browser to try the account demo.');
    }
    const key = await window.crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await window.crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: rounds, hash: 'SHA-256' }, key, 256);
    return bytesToHex(new Uint8Array(bits));
  }

  function newSalt() {
    if (!window.crypto || !window.crypto.getRandomValues) {
      throw new Error('Secure account setup is unavailable in this browser.');
    }
    const salt = new Uint8Array(16);
    window.crypto.getRandomValues(salt);
    return salt;
  }

  const signupForm = document.querySelector('[data-signup-form]');
  if (signupForm) {
    const feedback = signupForm.querySelector('[data-form-feedback]');
    signupForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!signupForm.checkValidity()) {
        showFeedback(feedback, 'Please complete each field with a valid name and email address.', true);
        signupForm.reportValidity();
        return;
      }
      const formData = new FormData(signupForm);
      const name = String(formData.get('name') || '').trim();
      const email = String(formData.get('email') || '').trim().toLowerCase();
      const password = String(formData.get('password') || '');
      const confirmPassword = String(formData.get('confirmPassword') || '');
      if (password.length < 8) {
        showFeedback(feedback, 'Choose a password with at least 8 characters.', true);
        return;
      }
      if (password !== confirmPassword) {
        showFeedback(feedback, 'Those passwords don’t match yet. Give it another try.', true);
        signupForm.querySelector('#signup-confirm')?.focus();
        return;
      }
      const accounts = readStore(STORAGE.accounts, []);
      if (accounts.some((account) => account.email === email)) {
        showFeedbackWithLink(feedback, 'There’s already an account with that email.', 'login.html', 'Log in instead.', true);
        return;
      }

      const button = signupForm.querySelector('[type="submit"]');
      const originalButtonText = button ? button.innerHTML : '';
      if (button) {
        button.disabled = true;
        button.textContent = 'Setting up your shelf…';
      }
      try {
        const salt = newSalt();
        const passwordHash = await hashPassword(password, salt);
        const account = { name, email, salt: bytesToHex(salt), passwordHash, rounds, createdAt: new Date().toISOString() };
        if (!writeStore(STORAGE.accounts, [...accounts, account])) {
          throw new Error('Your browser could not save the account. Check that local storage is enabled, then try again.');
        }
        writeStore(STORAGE.session, { name, email, signedInAt: new Date().toISOString() });
        refreshHeaderSession();
        signupForm.reset();
        showFeedbackWithLink(feedback, `You’re on the shelf, ${name.split(/\s+/)[0]}! Your demo account is ready.`, 'home.html', 'Explore the library.');
        showToast('Welcome to Book Bank. Your local demo account is ready.');
      } catch (error) {
        showFeedback(feedback, error.message || 'We couldn’t create that account. Please try again.', true);
      } finally {
        if (button) {
          button.disabled = false;
          button.innerHTML = originalButtonText;
        }
      }
    });
  }

  const loginForm = document.querySelector('[data-login-form]');
  if (loginForm) {
    const feedback = loginForm.querySelector('[data-form-feedback]');
    loginForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!loginForm.checkValidity()) {
        showFeedback(feedback, 'Enter the email and password for your Book Bank account.', true);
        loginForm.reportValidity();
        return;
      }
      const email = String(new FormData(loginForm).get('email') || '').trim().toLowerCase();
      const password = String(new FormData(loginForm).get('password') || '');
      const accounts = readStore(STORAGE.accounts, []);
      const account = accounts.find((item) => item.email === email);
      if (!account) {
        showFeedbackWithLink(feedback, 'We couldn’t find a local account for that email.', 'index.html#join', 'Create one first.', true);
        return;
      }
      try {
        const candidateHash = await hashPassword(password, hexToBytes(account.salt));
        if (candidateHash !== account.passwordHash) {
          showFeedback(feedback, 'That password doesn’t match this browser’s saved account.', true);
          return;
        }
        writeStore(STORAGE.session, { name: account.name, email: account.email, signedInAt: new Date().toISOString() });
        refreshHeaderSession();
        showFeedbackWithLink(feedback, `Welcome back, ${account.name.split(/\s+/)[0]}.`, 'home.html', 'Go to Discover.');
        showToast('You’re signed in to your local Book Bank preview.');
      } catch (error) {
        showFeedback(feedback, error.message || 'We couldn’t check that account. Please try again.', true);
      }
    });
  }

  document.querySelectorAll('[data-password-toggle]').forEach((toggle) => {
    toggle.addEventListener('click', () => {
      const input = document.getElementById(toggle.dataset.passwordToggle);
      if (!input) return;
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      toggle.textContent = show ? 'Hide' : 'Show';
      toggle.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    });
  });

  const donationForm = document.querySelector('[data-donation-form]');
  if (donationForm) {
    const feedback = donationForm.querySelector('[data-donation-feedback]');
    donationForm.addEventListener('submit', (event) => {
      event.preventDefault();
      if (!donationForm.checkValidity()) {
        showFeedback(feedback, 'Please fill in the book details, select a condition, and add your contact information.', true);
        donationForm.reportValidity();
        return;
      }
      const values = Object.fromEntries(new FormData(donationForm).entries());
      const donation = { ...values, createdAt: new Date().toISOString() };
      const donations = readStore(STORAGE.donations, []);
      if (!writeStore(STORAGE.donations, [...donations, donation])) {
        showFeedback(feedback, 'Your browser could not save this preview. Check local storage and try again.', true);
        return;
      }
      const firstName = String(values.donorName || '').trim().split(/\s+/)[0] || 'Reader';
      showFeedback(feedback, `Thanks, ${firstName}! “${String(values.title).trim()}” is on your local demo donation list. No pickup is scheduled automatically.`);
      showToast('Thank you for keeping a good story in motion.');
      donationForm.reset();
    });
  }

  const bookGrid = document.querySelector('[data-books-grid]');
  if (bookGrid) {
    const cards = Array.from(bookGrid.querySelectorAll('[data-book-item]'));
    const searchInput = document.querySelector('[data-book-search]');
    const sortSelect = document.querySelector('[data-book-sort]');
    const filterButtons = Array.from(document.querySelectorAll('[data-filter]'));
    const resultCount = document.querySelector('[data-results-count]');
    const emptyState = document.querySelector('[data-empty-results]');
    let activeFilter = 'all';
    let query = '';

    const reservations = new Set(readStore(STORAGE.requests, []));
    const reservationButtons = Array.from(document.querySelectorAll('[data-reserve]'));
    const refreshReservationButtons = () => {
      reservationButtons.forEach((button) => {
        const isSaved = reservations.has(button.dataset.reserve);
        button.setAttribute('aria-pressed', String(isSaved));
        const label = button.firstChild;
        if (label && label.nodeType === Node.TEXT_NODE) label.textContent = isSaved ? 'Request saved ' : 'Request to borrow ';
        const arrow = button.querySelector('.arrow-mark');
        if (arrow) arrow.textContent = isSaved ? '✓' : '↗';
      });
    };
    refreshReservationButtons();

    reservationButtons.forEach((button) => {
      button.addEventListener('click', () => {
        const id = button.dataset.reserve;
        const wasSaved = reservations.has(id);
        if (wasSaved) reservations.delete(id);
        else reservations.add(id);
        if (!writeStore(STORAGE.requests, Array.from(reservations))) {
          if (wasSaved) reservations.add(id);
          else reservations.delete(id);
          showToast('Your browser could not save that request. Check local storage and try again.', true);
          return;
        }
        refreshReservationButtons();
        showToast(wasSaved ? 'Removed from your local borrow requests.' : 'Request saved. This preview does not schedule a real pickup.');
      });
    });

    function updateBooks() {
      let visible = 0;
      const needle = query.trim().toLowerCase();
      cards.forEach((card) => {
        const categories = String(card.dataset.category || '').split(/\s+/);
        const searchable = `${card.dataset.title || ''} ${card.dataset.author || ''} ${card.textContent}`.toLowerCase();
        const matchesCategory = activeFilter === 'all' || categories.includes(activeFilter);
        const matchesQuery = !needle || searchable.includes(needle);
        const show = matchesCategory && matchesQuery;
        card.hidden = !show;
        if (show) visible += 1;
      });
      if (resultCount) resultCount.textContent = String(visible);
      if (emptyState) emptyState.hidden = visible !== 0;
    }

    filterButtons.forEach((button) => {
      button.addEventListener('click', () => {
        activeFilter = button.dataset.filter || 'all';
        filterButtons.forEach((item) => {
          const isActive = item === button;
          item.classList.toggle('is-active', isActive);
          item.setAttribute('aria-pressed', String(isActive));
        });
        updateBooks();
      });
    });
    searchInput?.addEventListener('input', () => {
      query = searchInput.value;
      updateBooks();
    });
    sortSelect?.addEventListener('change', () => {
      const mode = sortSelect.value;
      const sorted = [...cards];
      if (mode === 'title') sorted.sort((a, b) => a.dataset.title.localeCompare(b.dataset.title));
      else if (mode === 'available') sorted.sort((a, b) => Number(b.dataset.available === 'true') - Number(a.dataset.available === 'true') || a.dataset.title.localeCompare(b.dataset.title));
      else sorted.sort((a, b) => cards.indexOf(a) - cards.indexOf(b));
      sorted.forEach((card) => bookGrid.appendChild(card));
    });
    document.querySelector('[data-reset-filters]')?.addEventListener('click', () => {
      activeFilter = 'all';
      query = '';
      if (searchInput) searchInput.value = '';
      filterButtons.forEach((button) => {
        const isActive = button.dataset.filter === 'all';
        button.classList.toggle('is-active', isActive);
        button.setAttribute('aria-pressed', String(isActive));
      });
      updateBooks();
    });
    document.addEventListener('keydown', (event) => {
      const isTyping = event.target instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName);
      if (event.key === '/' && !isTyping && searchInput) {
        event.preventDefault();
        searchInput.focus();
      }
      if (event.key === 'Escape' && document.activeElement === searchInput && searchInput) {
        searchInput.value = '';
        query = '';
        updateBooks();
        searchInput.blur();
      }
    });
    updateBooks();
  }
})();
