/* 邀请码闸门：进入前必须先点亮一个暗号 */
(function () {
  'use strict';

  var LEN = 6;

  var gate = document.getElementById('gate');
  if (!gate) return;
  var card = gate.querySelector('.gate-card');
  var cells = Array.prototype.slice.call(gate.querySelectorAll('.gc'));
  var form = document.getElementById('gate-form');
  var msg = document.getElementById('gate-msg');
  var skip = document.getElementById('gate-skip');
  var shape = gate.querySelector('.gate-shape');
  var brandText = document.getElementById('brand-text');

  var data = { default: { to: '', line: '圣诞快乐，愿这棵树替我说一句。' }, codes: {} };
  var ready = null;

  /* ---------- 数据 ---------- */
  function load() {
    if (ready) return ready;
    ready = fetch('codes.json', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (j && j.codes && typeof j.codes === 'object') data = j;
        return data;
      })
      .catch(function () { return data; });
    return ready;
  }

  /* ---------- 闸门开合 ---------- */
  function lock() {
    gate.classList.remove('is-done');
    document.body.classList.add('gated');
  }

  function unlock(entry, instant) {
    applyPersona(entry);
    document.body.classList.remove('gated');
    if (instant) {
      gate.classList.add('is-done');
      setTimeout(function () { gate.remove(); }, 800);
      return;
    }
    // 把卡片换成一句问候，停一会儿再化开
    var to = entry && entry.to ? entry.to : '';
    var greet = entry && entry.greet ? entry.greet : (to ? to + '，圣诞快乐' : '圣诞快乐');
    var line = (entry && entry.line) || '';
    card.innerHTML =
      '<div class="gate-star">✦</div>' +
      '<h1 class="gate-hello">' + esc(greet) + '</h1>' +
      (line ? '<p class="gate-line">' + esc(line) + '</p>' : '') +
      '<p class="gate-sub" style="margin-top:18px">礼物正在点亮…</p>';
    setTimeout(function () {
      gate.classList.add('is-done');
      setTimeout(function () { gate.remove(); }, 900);
    }, 2400);
  }

  function applyPersona(entry) {
    var to = entry && entry.to ? entry.to : '';
    if (to) {
      if (brandText) brandText.textContent = '给 ' + to + ' 的圣诞夜';
      document.title = to + '，圣诞快乐 · 星愿手势圣诞树';
    }
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ---------- 输入 ---------- */
  function value() {
    return cells.map(function (c) { return c.value; }).join('').toUpperCase();
  }

  function clearCells() {
    cells.forEach(function (c) { c.value = ''; });
    cells[0].focus();
  }

  function fail(text) {
    gate.classList.add('is-error');
    msg.textContent = text;
    setTimeout(function () {
      gate.classList.remove('is-error');
      clearCells();
    }, 620);
  }

  cells.forEach(function (cell, i) {
    cell.addEventListener('input', function () {
      var v = cell.value.replace(/[^0-9a-z]/gi, '').toUpperCase();
      if (v.length > 1) {
        var chars = v.split('');
        for (var k = 0; k < chars.length && i + k < LEN; k++) cells[i + k].value = chars[k];
        cells[Math.min(i + chars.length, LEN - 1)].focus();
        return;
      }
      cell.value = v;
      if (v && i < LEN - 1) cells[i + 1].focus();
      if (value().length === LEN) setTimeout(submit, 180);
    });

    cell.addEventListener('keydown', function (e) {
      if (e.key === 'Backspace' && !cell.value && i > 0) {
        e.preventDefault();
        cells[i - 1].value = '';
        cells[i - 1].focus();
      } else if (e.key === 'ArrowLeft' && i > 0) {
        cells[i - 1].focus();
      } else if (e.key === 'ArrowRight' && i < LEN - 1) {
        cells[i + 1].focus();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        submit();
      }
    });

    cell.addEventListener('paste', function (e) {
      e.preventDefault();
      var t = (e.clipboardData || window.clipboardData).getData('text') || '';
      t = t.replace(/[^0-9a-z]/gi, '').toUpperCase().slice(0, LEN);
      if (!t) return;
      cells.forEach(function (c, k) { c.value = t[k] || ''; });
      if (t.length === LEN) submit();
      else cells[Math.min(t.length, LEN - 1)].focus();
    });

    cell.addEventListener('focus', function () { cell.select(); });
  });

  function submit() {
    var code = value();
    if (code.length < LEN) {
      fail('还差 ' + (LEN - code.length) + ' 位');
      return;
    }
    load().then(function (d) {
      var hit = d.codes && d.codes[code];
      if (hit) {
        unlock(hit);
      } else {
        fail('这个暗号不对，再想想');
      }
    });
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    submit();
  });

  skip.addEventListener('click', function () {
    load().then(function (d) {
      unlock(d.default || null);
    });
  });

  /* ---------- 启动：每次进站都要重新点亮一次暗号 ---------- */
  lock();
  load();

  var qs = new URLSearchParams(location.search);
  var k = (qs.get('k') || '').toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, LEN);

  if (k.length === LEN) {
    // 专属链接：先把暗号填进去让人看见，再自动点亮（不跳过邀请码这一步）
    cells.forEach(function (c, i) { c.value = k[i] || ''; });
    setTimeout(function () { submit(); }, 700);
  } else {
    setTimeout(function () { cells[0].focus(); }, 400);
  }})();
