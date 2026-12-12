(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const player = byId('cinema');
  const media = byId('film-media');
  const starter = byId('start-film');
  const cc = byId('film-cc');
  const complete = byId('film-complete');
  const failed = byId('film-failed');
  const fullscreen = byId('film-fullscreen');
  const toggles = {chapters:byId('film-menu'), links:byId('film-links'), notes:byId('film-notes')};
  const panel = byId('film-panel');
  const chapterPanel = byId('film-chapters');
  const tipsPanel = byId('film-tip-list');
  const tipsButton = byId('film-tips');
  const tip = byId('film-tip');
  const mobileText = byId('film-mobile-caption');
  const portrait = window.matchMedia('(max-aspect-ratio: 1/1)');
  const tabs = Array.from(panel.querySelectorAll('[role=tab]'));
  const {chapters=[],links=[],subtitles=[],version='v3'} = window.LESSON || {};
  // Заметки привязаны к хронометражу, позиция и субтитры — к версии видео.
  const timeline = 'danya:01:' + version + ':';
  const prefix = timeline + media.getAttribute('src') + ':';
  const safeURL = href => typeof href === 'string' && /^(https:\/\/[^/\s]+|(?:\.\/)?guide\.pdf(?:#page=\d+)?$)/i.test(href);
  const resources = links.filter(item => safeURL(item.url));
  let section = null;
  let notes;
  let bookmark = Number(read('position')) || 0;
  let pendingSeek = null;
  let lastSecond = -1;
  let activeChapter, activeTip;
  let tipsOn = read('tips') !== 'false';
  let started = false;

  function read(key) {
    try { return localStorage.getItem(prefix + key) } catch { return null }
  }
  function save(key,value) {
    try { localStorage.setItem(prefix + key, String(value)) } catch { /* Сеанс без постоянного хранилища. */ }
  }
  function clock(t) {
    return [Math.floor(t / 60), Math.floor(t % 60)].map(n => String(n).padStart(2,'0')).join(':');
  }
  function timeLabel(seconds) {
    const label = document.createElement('time');
    label.textContent = clock(seconds);
    label.dateTime = 'PT' + seconds + 'S';
    return label;
  }
  function remember(force=false) {
    if (!started || pendingSeek !== null || !media.readyState || media.error) return;
    bookmark = media.currentTime >= media.duration - .12 || media.ended ? 0 : media.currentTime;
    const second = Math.floor(bookmark);
    if (!force && second === lastSecond) return;
    lastSecond = second;
    save('position',bookmark);
  }

  // Все переходы по материалам остаются внешними для открытого урока.
  function resourceLink(link,item,withTime=false) {
    const label = document.createElement('span');
    if (item.ad) {
      const ad = document.createElement('small');
      ad.className = 'ad';
      ad.textContent = 'Реклама · Партнёрская ссылка';
      label.append(ad);
    }
    label.append(item.title);
    const arrow = document.createElementNS('http://www.w3.org/2000/svg','svg');
    arrow.setAttribute('class','outbound');
    arrow.setAttribute('aria-hidden','true');
    arrow.setAttribute('viewBox','0 0 24 24');
    const path = document.createElementNS(arrow.namespaceURI,'path');
    path.setAttribute('d','M6 18 18 6M6 6h12v12');
    arrow.append(path);
    link.replaceChildren();
    if (withTime && Number.isFinite(item.start)) link.append(timeLabel(item.start));
    link.append(label,arrow);
    link.setAttribute('href',item.url);
    link.rel = item.ad ? 'noopener noreferrer sponsored' : 'noopener noreferrer';
    link.target = '_blank';
    link.title = 'Откроется в новой вкладке';
  }
  const linkRows = new Map();
  for (const resource of resources) {
    if (!linkRows.has(resource.url)) {
      const row = document.createElement('a');
      resourceLink(row,resource,true);
      tipsPanel.append(row);
      linkRows.set(resource.url,row);
    }
  }
  function pauseForLink(event) {
    if (event.target.closest('a[href]') && event.button < 2) {
      media.pause();
      remember(true);
    }
  }
  player.addEventListener('click',pauseForLink);
  player.addEventListener('auxclick',pauseForLink);
  // Координаты внутри object-fit:contain за вычетом чёрных полей. На узком экране
  // тот же доступный с клавиатуры элемент перемещается под кадр правилами CSS.
  function positionTip() {
    if (tip.hidden || !media.videoWidth) return;
    const {clientWidth:w,clientHeight:h,videoWidth:vw,videoHeight:vh} = media;
    const scale = Math.min(w / vw,h / vh);
    if (!scale) return;
    player.style.setProperty('--cue-right', ((w-vw*scale)/2+16)+'px');
    player.style.setProperty('--cue-top', ((h-vh*scale)/2+16)+'px');
  }
  function updateTip(time) {
    const current = resources.find(item => time >= item.start && time < item.end);
    if (current !== activeTip) {
      tipsPanel.querySelector('[aria-current]')?.removeAttribute('aria-current');
      if (current) {
        linkRows.get(current.url).setAttribute('aria-current','true');
        resourceLink(tip,current);
      }
      activeTip = current;
    }
    const show = started && tipsOn && current && !media.error && !media.ended;
    if (!show && document.activeElement === tip) toggles.links.focus({preventScroll:true});
    if (show && tip.hidden) {
      tip.hidden = false;
      positionTip();
    } else if (!show) tip.hidden = true;
  }
  tipsButton.hidden = !resources.some(item => item.end > item.start);
  tipsButton.setAttribute('aria-pressed',String(tipsOn));
  tipsButton.addEventListener('click',() => {
    tipsOn = !tipsOn;
    tipsButton.setAttribute('aria-pressed',String(tipsOn));
    save('tips',tipsOn);
    updateTip(media.currentTime);
  });
  new ResizeObserver(positionTip).observe(media);
  media.addEventListener('resize',positionTip);
  document.fonts.ready.then(positionTip);

  // Текстовые дорожки в секундах из lesson-data.js работают также поверх file://.
  if (window.VTTCue && subtitles.length) {
    const track = media.addTextTrack('subtitles','Русский','ru');
    track.mode = 'hidden';
    // В этих репликах подсвеченный элемент занимает нижнюю часть кадра.
    // Ключ — начало реплики в секундах, значение — нижний край CC в процентах.
    const captionLines = new Map([
      [37.24, 60],   // Индикатор подключения
      [209.64, 29],  // Реквизиты
      [220.32, 29],  // Биллинг-адрес
      [231, 27],     // Страна, адрес, город и индекс
      [262.32, 34]   // Выпадающее меню с тарифами
    ]);
    for (const {start,end,text} of subtitles) {
      const cue = new VTTCue(start,end,text);
      // Позиция относится только к включаемой зрителем дорожке субтитров.
      cue.snapToLines = false;
      cue.lineAlign = 'end';
      cue.line = captionLines.get(start) ?? 89;
      track.addCue(cue);
    }
    function reflectCC() {
      const showing = Array.from(media.textTracks).some(t => t.mode === 'showing');
      cc.setAttribute('aria-pressed', String(showing));
      save('captions',showing);
    }
    function setCC(show) {
      for (const t of Array.from(media.textTracks)) {
        if (t.kind === 'captions' || t.kind === 'subtitles') {
          t.mode = t===track && show ? 'showing' : 'hidden';
        }
      }
      reflectCC();
    }
    setCC(read('captions') === 'true');
    media.textTracks.addEventListener('change',reflectCC);
    cc.addEventListener('click',() => setCC(cc.getAttribute('aria-pressed')!=='true'));
  } else cc.hidden = true;

  // В полноэкранный режим переходит плеер целиком, вместе со ссылками.
  if (document.fullscreenEnabled && player.requestFullscreen) {
    fullscreen.hidden = false;
    media.setAttribute('controlslist','nofullscreen');
    fullscreen.addEventListener('click',async () => {
      try {
        if (document.fullscreenElement === player) await document.exitFullscreen();
        else await player.requestFullscreen();
      } catch {
        fullscreen.hidden = true;
        media.removeAttribute('controlslist');
      }
    });
    document.addEventListener('fullscreenchange',() => {
      const big = document.fullscreenElement === player;
      fullscreen.title = big ? 'Выйти из полноэкранного режима' : 'На весь экран';
      fullscreen.setAttribute('aria-label',fullscreen.title);
      fullscreen.querySelector('path').setAttribute('d',big
        ? 'M9 3v6H3m12-6v6h6M3 15h6v6m12-6h-6v6'
        : 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6');
      if (big && section) showPanel(null);
    });
  }

  function showPanel(name,focus=false) {
    section = name;
    panel.hidden = !name;
    for (const [key,button] of Object.entries(toggles)) button.setAttribute('aria-expanded',String(name===key));
    if (!name) return;
    for (const tab of tabs) {
      const selected = tab.id === 'tab-' + name;
      tab.setAttribute('aria-selected',String(selected));
      tab.tabIndex = selected ? 0 : -1;
      const pane = byId(tab.getAttribute('aria-controls'));
      pane.hidden = !selected;
      if (selected) pane.querySelector('[aria-current]')?.scrollIntoView({block:'nearest'});
    }
    if (name==='notes') notes?.open();
    else if (focus) byId('tab-'+name).focus({preventScroll:true});
  }
  function jump(seconds) {
    if (!portrait.matches && section) {
      const trigger = toggles[section];
      showPanel(null);
      trigger.focus({preventScroll:true});
    }
    playFrom(seconds);
  }
  function markChapter(seconds) {
    const chapter = chapters.findLast(item => seconds >= item.start);
    if (chapter !== activeChapter) {
      activeChapter = chapter;
      chapterPanel.querySelector('[aria-current]')?.removeAttribute('aria-current');
      if (chapter) {
        chapterPanel.children[chapters.indexOf(chapter)].setAttribute('aria-current','true');
        mobileText.querySelector('time').textContent = clock(chapter.start);
        mobileText.querySelector('span').textContent = chapter.title;
      }
    }
    updateTip(seconds);
    notes?.refresh();
  }
  for (const {start,title} of chapters) {
    const button = document.createElement('button');
    button.type = 'button';
    const text = document.createElement('span');
    text.textContent = title;
    button.append(timeLabel(start),text);
    button.addEventListener('click',() => jump(start));
    chapterPanel.append(button);
  }
  toggles.chapters.hidden = byId('tab-chapters').hidden = !chapters.length;
  toggles.links.hidden = byId('tab-links').hidden = !resources.length;
  toggles.notes.hidden = byId('tab-notes').hidden = true;
  tabs.forEach(tab => {
    tab.addEventListener('click',() => showPanel(tab.id.slice(4)));
    tab.addEventListener('keydown',e => {
      const choices = tabs.filter(t => !t.hidden);
      let i = choices.indexOf(tab);
      if (e.key==='ArrowRight') i++;
      else if (e.key==='ArrowLeft') i--;
      else if (e.key==='Home') i=0;
      else if (e.key==='End') i=choices.length-1;
      else return;
      e.preventDefault();
      choices[(i + choices.length) % choices.length].focus();
    });
  });
  for (const [name,button] of Object.entries(toggles)) {
    button.addEventListener('click',() => showPanel(section===name ? null : name, true));
  }
  document.addEventListener('keydown',event => {
    if (event.key !== 'Escape' || !section || document.fullscreenElement) return;
    if (section==='notes' && notes?.escape()) return;
    const trigger = toggles[section];
    showPanel(null);
    trigger.focus({preventScroll:true});
  });
  portrait.addEventListener('change',() => {
    if (section!=='notes') showPanel(portrait.matches && chapters.length ? 'chapters' : null);
  });
  showPanel(portrait.matches && chapters.length ? 'chapters' : null);
  function applyPendingSeek() {
    if (pendingSeek===null || !media.readyState) return;
    media.currentTime = Math.max(0,Math.min(pendingSeek,media.duration-.12));
    pendingSeek = null;
  }
  function onMetadata() {
    if (!Number.isFinite(media.duration)) return;
    if (!notes) {
      notes = window.createLessonNotes({media,key:timeline+'notes',clock,jump,duration:media.duration});
      toggles.notes.hidden = byId('tab-notes').hidden = false;
    }
    if (!started) {
      if (!(bookmark >= 1 && bookmark < media.duration-.12)) bookmark = 0;
      byId('film-action').textContent = bookmark ? 'Продолжить с ' + clock(bookmark) : 'Смотреть урок';
      byId('film-duration').textContent = clock(Math.round(media.duration));
      markChapter(bookmark);
    }
    applyPendingSeek();
  }
  function playFrom(seconds) {
    failed.hidden = complete.hidden = starter.hidden = true;
    started = true;
    media.controls = true;
    media.inert = false;
    pendingSeek = Number(seconds) || 0;
    markChapter(pendingSeek);
    if (media.error) media.load();
    applyPendingSeek();
    media.play().catch(error => {
      if (error.name==='NotAllowedError') media.focus();
    });
  }
  function onError() {
    if (!media.error) return;
    tip.hidden = complete.hidden = starter.hidden = true;
    media.inert = true;
    failed.hidden = false;
  }
  starter.hidden = false;
  media.controls = false;
  starter.addEventListener('click',event => {
    playFrom(bookmark);
    if (!event.detail) media.focus({preventScroll:true});
  });
  media.addEventListener('loadedmetadata',onMetadata);
  media.addEventListener('seeked',() => {
    markChapter(media.currentTime);
    remember(true);
  });
  media.addEventListener('timeupdate',() => {
    if (!started || pendingSeek!==null) return;
    markChapter(media.currentTime);
    remember();
  });
  media.addEventListener('pause',() => remember(true));
  media.addEventListener('ended',() => {
    if (!media.ended) return;
    remember(true);
    tip.hidden = true;
    media.inert = true;
    complete.hidden = false;
    complete.querySelector('a').focus({preventScroll:true});
  });
  media.addEventListener('error',onError);
  window.addEventListener('pagehide',() => remember(true));
  byId('film-retry').addEventListener('click',() => playFrom(pendingSeek ?? bookmark));
  byId('film-again').addEventListener('click',() => playFrom(0));
  markChapter(bookmark);
  if (media.error) onError();
  else if (media.readyState) onMetadata();
})();

