(function () {
  'use strict';

  var STORAGE_KEY = 'doctobridge_captures_v1';
  var TARGET_HOST = 'simrs.rsuananda.com';
  var MAX_CAPTURES = 20;

  var activeTabId = null;
  var pageReady = false;
  var captures = [];
  var expandedIds = new Set();

  var els = {
    statusDot: document.getElementById('statusDot'),
    statusTitle: document.getElementById('statusTitle'),
    statusMeta: document.getElementById('statusMeta'),
    statusStats: document.getElementById('statusStats'),
    statTables: document.getElementById('statTables'),
    statNetwork: document.getElementById('statNetwork'),
    btnResetLog: document.getElementById('btnResetLog'),
    toast: document.getElementById('toast'),
    btnCaptureRanap: document.getElementById('btnCaptureRanap'),
    btnCaptureRalan: document.getElementById('btnCaptureRalan'),
    customLabelInput: document.getElementById('customLabelInput'),
    btnCaptureOther: document.getElementById('btnCaptureOther'),
    captureCount: document.getElementById('captureCount'),
    captureList: document.getElementById('captureList'),
    btnClearAll: document.getElementById('btnClearAll'),
    btnDownloadJson: document.getElementById('btnDownloadJson'),
    btnCopyJson: document.getElementById('btnCopyJson'),
  };

  var toastTimer = null;
  function showToast(message, type) {
    if (!els.toast) return;
    if (toastTimer) clearTimeout(toastTimer);
    els.toast.textContent = message;
    els.toast.className = 'toast show ' + (type || 'info');
    toastTimer = setTimeout(function () {
      els.toast.className = 'toast';
    }, 3200);
  }

  function setCaptureButtonsEnabled(enabled) {
    els.btnCaptureRanap.disabled = !enabled;
    els.btnCaptureRalan.disabled = !enabled;
    els.btnCaptureOther.disabled = !enabled;
  }

  function formatTime(isoStr) {
    try {
      var d = new Date(isoStr);
      return d.toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
    } catch {
      return isoStr || '';
    }
  }

  function formatFileStamp() {
    var d = new Date();
    function pad(n) {
      return String(n).padStart(2, '0');
    }
    return (
      d.getFullYear() +
      pad(d.getMonth() + 1) +
      pad(d.getDate()) +
      '-' +
      pad(d.getHours()) +
      pad(d.getMinutes())
    );
  }

  function countSnapshotStats(snapshot) {
    if (!snapshot) return { tables: 0, requests: 0 };
    var tables = Array.isArray(snapshot.domTables) ? snapshot.domTables.length : 0;
    var requests = Array.isArray(snapshot.networkRequests) ? snapshot.networkRequests.length : 0;
    if (Array.isArray(snapshot.childFrames)) {
      snapshot.childFrames.forEach(function (cf) {
        if (Array.isArray(cf.domTables)) tables += cf.domTables.length;
        if (Array.isArray(cf.networkRequests)) requests += cf.networkRequests.length;
      });
    }
    return { tables: tables, requests: requests };
  }

  function buildExportBundle() {
    return {
      tool: 'DoctoBridge — SIMRS RS Ananda',
      version: '0.1.0',
      host: TARGET_HOST,
      exportedAt: new Date().toISOString(),
      totalCaptures: captures.length,
      captures: captures,
    };
  }

  function saveCaptures() {
    return new Promise(function (resolve) {
      var obj = {};
      obj[STORAGE_KEY] = captures;
      chrome.storage.local.set(obj, function () {
        resolve();
      });
    });
  }

  function loadCaptures() {
    return new Promise(function (resolve) {
      chrome.storage.local.get([STORAGE_KEY], function (res) {
        var list = res && Array.isArray(res[STORAGE_KEY]) ? res[STORAGE_KEY] : [];
        captures = list;
        resolve(list);
      });
    });
  }

  function renderCaptures() {
    els.captureCount.textContent = String(captures.length);
    var hasItems = captures.length > 0;
    els.btnClearAll.hidden = !hasItems;
    els.btnDownloadJson.disabled = !hasItems;
    els.btnCopyJson.disabled = !hasItems;

    els.captureList.textContent = '';

    if (!hasItems) {
      var empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent =
        'Belum ada capture. Buka halaman Pasien Ruangan atau Poli di simrs.rsuananda.com lalu klik tombol Capture.';
      els.captureList.appendChild(empty);
      return;
    }

    captures.forEach(function (item) {
      var stats = countSnapshotStats(item.snapshot);
      var isExpanded = expandedIds.has(item.id);

      var card = document.createElement('div');
      card.className = 'capture-item';

      var top = document.createElement('div');
      top.className = 'capture-item-top';

      var titleWrap = document.createElement('div');
      titleWrap.className = 'capture-title-wrap';

      var badge = document.createElement('span');
      badge.className =
        'cat-badge ' +
        (item.category === 'ranap'
          ? 'cat-ranap'
          : item.category === 'ralan'
          ? 'cat-ralan'
          : 'cat-lainnya');
      badge.textContent =
        item.category === 'ranap' ? 'Ruangan' : item.category === 'ralan' ? 'Poli' : 'Lainnya';

      var labelSpan = document.createElement('span');
      labelSpan.className = 'capture-label';
      labelSpan.textContent = item.label;
      labelSpan.title = item.label;

      titleWrap.appendChild(badge);
      titleWrap.appendChild(labelSpan);

      var actionsInline = document.createElement('div');
      actionsInline.className = 'capture-actions-inline';

      var btnToggle = document.createElement('button');
      btnToggle.type = 'button';
      btnToggle.className = 'btn-link';
      btnToggle.textContent = isExpanded ? 'Tutup JSON' : 'Lihat JSON';
      btnToggle.addEventListener('click', function () {
        if (expandedIds.has(item.id)) {
          expandedIds.delete(item.id);
        } else {
          expandedIds.add(item.id);
        }
        renderCaptures();
      });

      var btnDelete = document.createElement('button');
      btnDelete.type = 'button';
      btnDelete.className = 'btn-link danger';
      btnDelete.textContent = 'Hapus';
      btnDelete.addEventListener('click', function () {
        captures = captures.filter(function (c) {
          return c.id !== item.id;
        });
        expandedIds.delete(item.id);
        saveCaptures().then(renderCaptures);
      });

      actionsInline.appendChild(btnToggle);
      actionsInline.appendChild(btnDelete);

      top.appendChild(titleWrap);
      top.appendChild(actionsInline);

      var sub = document.createElement('div');
      sub.className = 'capture-sub';

      var metaText = document.createElement('span');
      var path = (item.snapshot && item.snapshot.meta && item.snapshot.meta.pathname) || '/';
      metaText.textContent =
        path + ' • ' + stats.tables + ' tabel • ' + stats.requests + ' API';

      var timeText = document.createElement('span');
      timeText.textContent = formatTime(item.capturedAt);

      sub.appendChild(metaText);
      sub.appendChild(timeText);

      card.appendChild(top);
      card.appendChild(sub);

      if (isExpanded) {
        var pre = document.createElement('pre');
        pre.className = 'json-preview open';
        pre.textContent = JSON.stringify(item, null, 2);
        card.appendChild(pre);
      }

      els.captureList.appendChild(card);
    });
  }

  function sendTabMessage(tabId, message) {
    return new Promise(function (resolve, reject) {
      chrome.tabs.sendMessage(tabId, message, function (response) {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        resolve(response);
      });
    });
  }

  function refreshActiveTabStatus() {
    chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
      var tab = tabs && tabs[0];
      if (!tab || !tab.id) {
        els.statusDot.className = 'dot warn';
        els.statusTitle.textContent = 'Tab tidak ditemukan';
        els.statusMeta.textContent = 'Buka tab simrs.rsuananda.com terlebih dahulu.';
        setCaptureButtonsEnabled(false);
        return;
      }

      activeTabId = tab.id;
      var parsedHost = '';
      try {
        parsedHost = new URL(tab.url || '').hostname;
      } catch {
        parsedHost = '';
      }

      if (parsedHost !== TARGET_HOST) {
        pageReady = false;
        els.statusDot.className = 'dot warn';
        els.statusTitle.textContent = 'Bukan halaman SIMRS RS Ananda';
        els.statusMeta.textContent = 'Buka https://' + TARGET_HOST + '/ lalu klik extension ini lagi.';
        els.statusStats.hidden = true;
        els.btnResetLog.hidden = true;
        setCaptureButtonsEnabled(false);
        return;
      }

      sendTabMessage(activeTabId, { type: 'GET_STATUS' })
        .then(function (res) {
          if (!res || !res.ok) {
            throw new Error('Inspector belum siap');
          }
          pageReady = true;
          els.statusDot.className = 'dot ok';
          els.statusTitle.textContent = 'Terhubung ke SIMRS RS Ananda';
          els.statusMeta.textContent = (res.pathname || '/') + (res.title ? ' — ' + res.title : '');
          els.statTables.textContent = (res.tableCount || 0) + ' Tabel';
          els.statNetwork.textContent = (res.networkCount || 0) + ' API/XHR';
          els.statusStats.hidden = false;
          els.btnResetLog.hidden = false;
          setCaptureButtonsEnabled(true);
        })
        .catch(function () {
          pageReady = false;
          els.statusDot.className = 'dot warn';
          els.statusTitle.textContent = 'Inspector belum aktif di tab ini';
          els.statusMeta.textContent = 'Muat ulang (Refresh) halaman SIMRS terlebih dahulu setelah pasang extension.';
          els.statusStats.hidden = true;
          els.btnResetLog.hidden = true;
          setCaptureButtonsEnabled(false);
        });
    });
  }

  function runCapture(category, label) {
    if (!activeTabId || !pageReady) return;
    setCaptureButtonsEnabled(false);
    showToast('Mengambil struktur halaman (data sensitif disensor otomatis)...', 'info');

    sendTabMessage(activeTabId, { type: 'INSPECT_PAGE' })
      .then(function (res) {
        if (!res || !res.ok || !res.snapshot) {
          throw new Error('Gagal membaca struktur halaman');
        }
        var record = {
          id: 'cap_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
          category: category,
          label: label,
          capturedAt: new Date().toISOString(),
          snapshot: res.snapshot,
        };
        captures.unshift(record);
        if (captures.length > MAX_CAPTURES) {
          captures = captures.slice(0, MAX_CAPTURES);
        }
        expandedIds.clear();
        return saveCaptures().then(function () {
          renderCaptures();
          refreshActiveTabStatus();
          var stats = countSnapshotStats(res.snapshot);
          showToast(
            'Tersimpan: ' + label + ' (' + stats.tables + ' tabel, ' + stats.requests + ' API)',
            'ok'
          );
        });
      })
      .catch(function (err) {
        showToast(err && err.message ? err.message : 'Gagal capture halaman', 'err');
        refreshActiveTabStatus();
      });
  }

  els.btnCaptureRanap.addEventListener('click', function () {
    runCapture('ranap', 'Pasien Ruangan (Ranap)');
  });

  els.btnCaptureRalan.addEventListener('click', function () {
    runCapture('ralan', 'Pasien Poli (Ralan)');
  });

  els.btnCaptureOther.addEventListener('click', function () {
    var custom = (els.customLabelInput.value || '').trim();
    runCapture('lainnya', custom || 'Halaman Lain');
  });

  els.btnResetLog.addEventListener('click', function () {
    if (!activeTabId) return;
    sendTabMessage(activeTabId, { type: 'CLEAR_NETWORK_LOG' })
      .then(function () {
        showToast('Log API/XHR pada tab ini direset.', 'info');
        refreshActiveTabStatus();
      })
      .catch(function () {
        showToast('Gagal mereset log tab.', 'err');
      });
  });

  els.btnClearAll.addEventListener('click', function () {
    captures = [];
    expandedIds.clear();
    saveCaptures().then(function () {
      renderCaptures();
      showToast('Semua capture tersimpan dihapus.', 'info');
    });
  });

  els.btnDownloadJson.addEventListener('click', function () {
    if (captures.length === 0) return;
    var bundle = buildExportBundle();
    var jsonText = JSON.stringify(bundle, null, 2);
    var blob = new Blob([jsonText], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'simrs-ananda-struktur-' + formatFileStamp() + '.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
    showToast('File JSON struktur berhasil diunduh.', 'ok');
  });

  els.btnCopyJson.addEventListener('click', function () {
    if (captures.length === 0) return;
    var bundle = buildExportBundle();
    var jsonText = JSON.stringify(bundle, null, 2);
    navigator.clipboard
      .writeText(jsonText)
      .then(function () {
        var oldText = els.btnCopyJson.textContent;
        els.btnCopyJson.textContent = 'Tersalin!';
        showToast('JSON struktur disalin ke clipboard.', 'ok');
        setTimeout(function () {
          els.btnCopyJson.textContent = oldText;
        }, 1800);
      })
      .catch(function () {
        showToast('Gagal menyalin ke clipboard. Gunakan tombol Download JSON.', 'err');
      });
  });

  loadCaptures().then(renderCaptures);
  refreshActiveTabStatus();
})();
