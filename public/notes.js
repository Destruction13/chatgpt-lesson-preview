// Личные заметки принадлежат конкретному монтажу урока и хранятся на устройстве.
'use strict';
window.createLessonNotes = function ({media, key, clock, jump, duration}) {
  const byId = id => document.getElementById(id);
  const panel = byId('film-notebook');
  const input = byId('note-text');
  const form = byId('note-form');
  const save = byId('note-save');
  const cancel = byId('note-cancel');
  const bookmark = byId('note-bookmark');
  const list = byId('note-list');
  const status = byId('note-status');
  const stamp = byId('note-time');
  let notes = [], editing = null, deleting = null, anchor = 0, persistent = true;
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (Array.isArray(saved)) {
      notes = saved.filter(n => n && Number.isFinite(n.time) && n.time >= 0 &&
        n.time <= duration && typeof n.text === 'string').sort((a,b) => a.time-b.time);
    }
  } catch { persistent = false }

  function report(message = '') {
    status.textContent = persistent
      ? message || 'Заметки хранятся в этом браузере.'
      : (message + ' Только до перезагрузки страницы.').trim();
  }
  function persist(message) {
    try {
      localStorage.setItem(key, JSON.stringify(notes));
      persistent = true;
    } catch { persistent = false }
    report(message);
  }
  function timeNow() {
    return Math.max(0, Math.min(duration, media.currentTime));
  }
  function updateTime() {
    if (!editing && !input.value.trim()) anchor = timeNow();
    const text = clock(anchor);
    if (stamp.textContent !== text) {
      stamp.textContent = text;
      stamp.dateTime = 'PT' + Math.floor(anchor) + 'S';
    }
  }
  function pauseAndFocus() {
    media.pause();
    updateTime();
    panel.scrollTop = 0;
    input.focus({preventScroll:true});
  }
  function setEditing(note = null) {
    editing = note;
    input.value = note?.text || '';
    byId('note-label').textContent = note ? 'Изменить заметку' : 'Новая заметка';
    cancel.hidden = !note;
    bookmark.hidden = Boolean(note);
    save.disabled = !input.value.trim();
    if (note) anchor = note.time;
    updateTime();
  }
  function action(kind, title, handle, path) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.note = kind;
    if (path) {
      button.title = title;
      button.setAttribute('aria-label', title);
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox','0 0 24 24');
      svg.setAttribute('aria-hidden','true');
      const line = document.createElementNS(svg.namespaceURI, 'path');
      line.setAttribute('d', path);
      svg.append(line);
      button.append(svg);
    } else button.textContent = title;
    button.addEventListener('click', handle);
    return button;
  }
  function render() {
    list.replaceChildren();
    if (!notes.length) {
      const empty = document.createElement('p');
      empty.textContent = 'Для быстрой отметки без текста нажмите «Закладка».';
      list.append(empty);
    }
    for (const note of notes) {
      const row = document.createElement('div');
      row.className = 'note-row';
      const time = clock(note.time);
      if (deleting === note) {
        const label = document.createElement('span');
        label.textContent = (note.text ? 'Удалить заметку ' : 'Удалить закладку ') + time + '?';
        const agree = action('confirm', 'Удалить', () => {
          if (note === editing) setEditing();
          notes.splice(notes.indexOf(note), 1);
          deleting = null;
          persist('Отметка удалена.');
          render();
          (list.querySelector('button') || input).focus();
        });
        agree.id = 'note-confirm';
        row.append(label, action('keep','Отмена', cancelDelete), agree);
      } else {
        const play = action('jump', '', () => jump(note.time));
        const tag = document.createElement('time');
        tag.textContent = time;
        tag.dateTime = 'PT' + Math.floor(note.time) + 'S';
        const body = document.createElement('span');
        body.textContent = note.text || 'Закладка';
        play.append(tag, body);
        const edit = action('edit','Изменить отметку ' + time, () => {
          deleting = null;
          render();
          setEditing(note);
          pauseAndFocus();
          report();
        },'M4 20l5-1 12-12-4-4L5 15zM14 6l4 4');
        const remove = action('delete','Удалить отметку ' + time, () => {
          deleting = note;
          render();
          list.querySelector('[data-note=keep]').focus();
        },'M3 6h18M9 6V3h6v3m-10 0 1 15h12l1-15m-9 4v7m4-7v7');
        row.append(play, edit, remove);
      }
      list.append(row);
    }
  }
  function cancelDelete() {
    const i = notes.indexOf(deleting);
    if (i < 0) return;
    deleting = null;
    render();
    list.children[i].querySelector('[data-note=delete]').focus();
  }
  function storeNote(isBookmark) {
    const text = isBookmark ? '' : input.value.trim();
    if (!text && !isBookmark) return;
    if (isBookmark && notes.some(n => !n.text && Math.floor(n.time) === Math.floor(anchor))) {
      report('На ' + clock(anchor) + ' уже есть закладка.');
      return;
    }
    const note = editing || {time:anchor};
    note.text = text;
    if (!editing) notes.push(note);
    notes.sort((a,b) => a.time-b.time);
    deleting = null;
    persist((isBookmark ? 'Закладка' : 'Заметка') + ' на ' + clock(anchor) + ' сохранена.');
    if (!isBookmark) setEditing();
    render();
    const entry = list.children[notes.indexOf(note)];
    entry.querySelector('button').focus({preventScroll:true});
    entry.scrollIntoView({block:'nearest'});
  }
  input.addEventListener('focus', () => { media.pause(); updateTime() });
  input.addEventListener('input', () => {
    save.disabled = !input.value.trim();
    updateTime();
    report();
  });
  input.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      storeNote(false);
    }
  });
  cancel.addEventListener('click', () => { setEditing(); pauseAndFocus(); report() });
  bookmark.addEventListener('click', () => storeNote(true));
  form.addEventListener('submit', e => { e.preventDefault(); storeNote(false) });
  render();
  report();
  return {
    open() { deleting = null; render(); pauseAndFocus() },
    refresh() { if (!panel.hidden) updateTime() },
    escape() {
      if (!deleting) return false;
      cancelDelete();
      return true;
    }
  };
};

