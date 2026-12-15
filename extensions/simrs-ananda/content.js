(function () {
  'use strict';

  if (window.__DOCTOBRIDGE_CONTENT_LOADED__) return;
  window.__DOCTOBRIDGE_CONTENT_LOADED__ = true;

  var MAX_NETWORK_LOGS = 80;
  var isTopFrame = window === window.top;
  var networkLogs = [];

  // Deterministic anonymizer session maps (per frame)
  var patientNameMap = new Map();
  var patientNameCounter = 0;
  var doctorNameMap = new Map();
  var doctorNameCounter = 0;

  var CATEGORICAL_KEY_RE =
    /jaminan|penjamin|cara.?bayar|bayar|asuransi|png.?jawab|kd.?pj|kelas|class|kamar|ruang|bangsal|ward|bed|unit|poli|poliklinik|tipe|jenis|dpjp|peran|role|konsul|raber|leader|status|stts|pulang|lanjut|tarif|biaya|spesialis|smf|departemen|instalasi/i;
  var PATIENT_NAME_KEY_RE =
    /(?:^|_|\b)(?:nama|nm_pasien|pasien|patient|ibu|keluarga|penanggung|pj_nama|nama_pj|keluarga_nama)(?:$|_|\b)/i;
  var DOCTOR_NAME_KEY_RE =
    /(?:^|_|\b)(?:dokter_nama|nm_dokter|nama_dokter|dokter|dpjp)(?:$|_|\b)/i;
  var RM_KEY_RE = /(?:no_rm|norm|rkm_medis|rekam_medis|\brm\b|mrn)/i;
  var REG_KEY_RE = /(?:no_rawat|no_reg|reg_no|no_kunjungan)/i;
  var NIK_KEY_RE = /(?:nik|ktp)/i;
  var BPJS_KEY_RE = /(?:no_peserta|no_kartu|bpjs_no|noka)/i;
  var SEP_KEY_RE = /(?:^|_|\b)(?:sep|no_sep)(?:$|_|\b)/i;
  var PHONE_KEY_RE = /(?:telp|telepon|hp|phone|wa|no_tlp|tlp|no_hp)/i;
  var ADDRESS_KEY_RE = /(?:alamat|address|kelurahan|kecamatan|kabupaten|kota|provinsi)/i;
  var EMAIL_KEY_RE = /(?:email|surel)/i;
  var DOB_KEY_RE = /(?:tmp_lahir|tgl_lahir|tempat_lahir|tanggal_lahir|dob)/i;

  var ROLE_ONLY_RE =
    /^(?:leader|utama|dpjp\s*utama|raber|rawat\s*bersama|konsul|konsulen|sp\.?\s*[a-z]{1,4}|neurologi|saraf|penyakit\s*dalam|ipd|bedah|anak|obgyn|jantung|paru|-|–|\s)*$/i;

  function cleanSpaces(str) {
    return String(str == null ? '' : str).replace(/\s+/g, ' ').trim();
  }

  function isCategoricalKey(key) {
    if (!key) return false;
    return CATEGORICAL_KEY_RE.test(String(key));
  }

  function isCategoricalRoleOnlyKey(key) {
    return /(?:peran|role|konsul|raber|leader|spesialis|smf|departemen|instalasi|status|stts|jaminan|penjamin|bayar|asuransi|kelas|class|kamar|ruang|bangsal|ward|bed|unit|poli|poliklinik|tipe|jenis|tarif|biaya)/i.test(
      String(key || '')
    );
  }

  function scrubInlinePii(text) {
    var out = cleanSpaces(text);
    if (!out) return out;
    out = out.replace(/\b\d{4}[A-Za-z]\d{6,}[A-Za-z0-9]{4,}\b/g, '[MASKED_SEP]');
    out = out.replace(/\b\d{16}\b/g, '[MASKED_NIK]');
    out = out.replace(/\b\d{13}\b/g, '[MASKED_BPJS]');
    out = out.replace(/(?:\+62|62|0)8\d(?:[\s-]?\d){7,11}\b/g, '[MASKED_PHONE]');
    out = out.replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[MASKED_EMAIL]');
    out = out.replace(
      /\b(Tn\.|Ny\.|Nn\.|An\.|By\.|Sdr\.|Sdri\.|Bp\.|Bpk\.)\s+([A-Za-z][A-Za-z'.-]*(?:\s+[A-Za-z][A-Za-z'.-]*){0,4})/g,
      function (_m, prefix, rawName) {
        var key = rawName.toLowerCase();
        if (!patientNameMap.has(key)) {
          patientNameCounter += 1;
          patientNameMap.set(key, 'PASIEN_' + patientNameCounter);
        }
        return prefix + ' ' + patientNameMap.get(key);
      }
    );
    return out;
  }

  function maskPatientName(val) {
    var cleaned = cleanSpaces(val);
    if (!cleaned || cleaned === '-' || cleaned === '–') return cleaned;
    var prefixMatch = cleaned.match(/^(Tn\.?|Ny\.?|Nn\.?|An\.?|By\.?|Sdr\.?|Sdri\.?|Bp\.?|Bpk\.?|Ibu)\s+(.+)$/i);
    var prefix = prefixMatch ? prefixMatch[1] : '';
    var body = prefixMatch ? prefixMatch[2] : cleaned;
    // Strip trailing RM/age in parenthesis if attached, scrub inline patterns inside trailing part
    var key = body.toLowerCase();
    if (!patientNameMap.has(key)) {
      patientNameCounter += 1;
      patientNameMap.set(key, 'PASIEN_' + patientNameCounter);
    }
    var token = patientNameMap.get(key);
    return prefix ? prefix + ' ' + token : token;
  }

  function maskDoctorValue(val) {
    var cleaned = cleanSpaces(val);
    if (!cleaned || cleaned === '-' || cleaned === '–') return cleaned;
    if (ROLE_ONLY_RE.test(cleaned)) {
      return cleaned;
    }
    // Preserve role & specialty tokens while masking doctor person name
    var preservedTags = [];
    var tagRe = /\b(?:Leader|Utama|Raber|Rawat\s+Bersama|Konsul(?:en)?|Sp\.?\s*[A-Z]{1,4}(?:\([A-Z]\))?)\b/gi;
    var tagMatch;
    while ((tagMatch = tagRe.exec(cleaned)) !== null) {
      if (preservedTags.indexOf(tagMatch[0]) === -1) {
        preservedTags.push(tagMatch[0]);
      }
    }
    var key = cleaned.toLowerCase();
    if (!doctorNameMap.has(key)) {
      doctorNameCounter += 1;
      doctorNameMap.set(key, 'DOKTER_' + doctorNameCounter);
    }
    var alias = doctorNameMap.get(key);
    return preservedTags.length > 0 ? alias + ' (' + preservedTags.join(', ') + ')' : alias;
  }

  function maskRmValue(val) {
    var cleaned = cleanSpaces(val);
    if (!cleaned) return cleaned;
    var digitCount = 0;
    var totalDigits = (cleaned.match(/\d/g) || []).length;
    if (totalDigits === 0) return '[MASKED_RM]';
    var keepFirst = totalDigits >= 4 ? 2 : 0;
    return cleaned.replace(/\d/g, function (d) {
      digitCount += 1;
      return digitCount <= keepFirst ? d : 'X';
    });
  }

  function maskRegValue(val) {
    var cleaned = cleanSpaces(val);
    if (!cleaned) return cleaned;
    // Preserve leading date/prefix segments (e.g. 2026/12/08/ or REG-2026-) and mask trailing sequence digits
    var match = cleaned.match(/^(.+?[/\-_])(\d{2,})$/);
    if (match) {
      return match[1] + match[2].replace(/\d/g, 'X');
    }
    var totalDigits = (cleaned.match(/\d/g) || []).length;
    if (totalDigits <= 4) return cleaned.replace(/\d/g, 'X');
    var idx = 0;
    return cleaned.replace(/\d/g, function (d) {
      idx += 1;
      return idx <= totalDigits - 4 ? d : 'X';
    });
  }

  function maskValueByKey(key, value) {
    if (value == null) return value;
    if (typeof value === 'number' || typeof value === 'boolean') {
      if (RM_KEY_RE.test(key || '')) return maskRmValue(String(value));
      if (NIK_KEY_RE.test(key || '')) return '[MASKED_NIK]';
      if (BPJS_KEY_RE.test(key || '')) return '[MASKED_BPJS]';
      if (PHONE_KEY_RE.test(key || '')) return '[MASKED_PHONE]';
      return value;
    }

    var str = cleanSpaces(value);
    if (!str) return str;
    var k = String(key || '');

    // Order matters: check explicit PII IDs & names first, then doctor/role, then categorical preserve
    if (NIK_KEY_RE.test(k)) return '[MASKED_NIK]';
    if (BPJS_KEY_RE.test(k)) return '[MASKED_BPJS]';
    if (SEP_KEY_RE.test(k)) return '[MASKED_SEP]';
    if (PHONE_KEY_RE.test(k)) return '[MASKED_PHONE]';
    if (ADDRESS_KEY_RE.test(k)) return '[MASKED_ALAMAT]';
    if (EMAIL_KEY_RE.test(k)) return '[MASKED_EMAIL]';
    if (DOB_KEY_RE.test(k)) return '[MASKED_TTL]';
    if (RM_KEY_RE.test(k)) return maskRmValue(str);
    if (REG_KEY_RE.test(k)) return maskRegValue(str);
    if (PATIENT_NAME_KEY_RE.test(k) && !isCategoricalRoleOnlyKey(k)) {
      return maskPatientName(str);
    }
    if (DOCTOR_NAME_KEY_RE.test(k) && !/(?:peran|role|spesialis|smf|status)/i.test(k)) {
      return maskDoctorValue(str);
    }
    if (isCategoricalKey(k)) {
      // Preserve categorical values intact, only strip accidental 16-digit NIK/13-digit BPJS/phone
      return str
        .replace(/\b\d{16}\b/g, '[MASKED_NIK]')
        .replace(/\b\d{13}\b/g, '[MASKED_BPJS]')
        .replace(/(?:\+62|62|0)8\d(?:[\s-]?\d){7,11}\b/g, '[MASKED_PHONE]');
    }
    return scrubInlinePii(str);
  }

  function anonymizeJsonValue(val, key, depth) {
    if (depth > 6) return '[MAX_DEPTH]';
    if (val === null || val === undefined) return val;
    if (typeof val !== 'object') {
      return maskValueByKey(key, val);
    }
    if (Array.isArray(val)) {
      var slice = val.slice(0, 10);
      return slice.map(function (item) {
        return anonymizeJsonValue(item, key, depth + 1);
      });
    }
    var out = {};
    var keys = Object.keys(val);
    for (var i = 0; i < keys.length; i++) {
      var childKey = keys[i];
      out[childKey] = anonymizeJsonValue(val[childKey], childKey, depth + 1);
    }
    return out;
  }

  function inferSchema(val, depth) {
    if (depth > 5) return 'any';
    if (val === null) return 'null';
    if (Array.isArray(val)) {
      if (val.length === 0) return ['unknown'];
      var firstNonNull = val.find(function (item) {
        return item !== null && item !== undefined;
      });
      return [inferSchema(firstNonNull === undefined ? null : firstNonNull, depth + 1)];
    }
    if (typeof val === 'object') {
      var objSchema = {};
      var keys = Object.keys(val).slice(0, 50);
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        objSchema[k] = inferSchema(val[k], depth + 1);
      }
      return objSchema;
    }
    return typeof val;
  }

  function collectCategoricalDistinct(items) {
    var buckets = {};
    for (var i = 0; i < items.length; i++) {
      var row = items[i];
      if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
      var keys = Object.keys(row);
      for (var j = 0; j < keys.length; j++) {
        var k = keys[j];
        if (!isCategoricalKey(k)) continue;
        var raw = row[k];
        if (raw === null || raw === undefined) continue;
        if (typeof raw === 'object') continue;
        var safeVal = maskValueByKey(k, raw);
        var text = cleanSpaces(safeVal);
        if (!text) continue;
        if (!buckets[k]) buckets[k] = [];
        if (buckets[k].indexOf(text) === -1 && buckets[k].length < 40) {
          buckets[k].push(text);
        }
      }
    }
    return buckets;
  }

  function findCandidateArrays(val, path, depth, results) {
    if (depth > 5 || !val || typeof val !== 'object') return;
    if (Array.isArray(val)) {
      if (val.length > 0 && typeof val[0] === 'object' && val[0] !== null) {
        var sampleItems = val.slice(0, 2).map(function (item) {
          return anonymizeJsonValue(item, '', 0);
        });
        results.push({
          path: path,
          itemCount: val.length,
          sampleItems: sampleItems,
          categoricalDistinctValues: collectCategoricalDistinct(val),
        });
      }
      return;
    }
    var keys = Object.keys(val);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      findCandidateArrays(val[k], path + '.' + k, depth + 1, results);
    }
  }

  function parseUrlParts(rawUrl) {
    try {
      var parsed = new URL(rawUrl, window.location.href);
      return {
        pathname: parsed.pathname,
        queryKeys: Array.from(new Set(Array.from(parsed.searchParams.keys()))),
      };
    } catch {
      return {
        pathname: String(rawUrl || ''),
        queryKeys: [],
      };
    }
  }

  function summarizeHtmlTable(tableEl) {
    var headers = [];
    var headerRow = tableEl.querySelector('thead tr');
    if (headerRow) {
      Array.from(headerRow.querySelectorAll('th, td')).forEach(function (cell) {
        headers.push(cleanSpaces(cell.textContent));
      });
    } else {
      var firstRow = tableEl.querySelector('tr');
      if (firstRow && firstRow.querySelector('th')) {
        Array.from(firstRow.querySelectorAll('th, td')).forEach(function (cell) {
          headers.push(cleanSpaces(cell.textContent));
        });
      }
    }

    var allRows = Array.from(tableEl.querySelectorAll('tbody tr'));
    if (allRows.length === 0) {
      allRows = Array.from(tableEl.querySelectorAll('tr')).slice(headers.length > 0 ? 1 : 0);
    }

    var sampleRows = allRows.slice(0, 2).map(function (tr) {
      var cells = Array.from(tr.querySelectorAll('td, th'));
      return cells.map(function (td, idx) {
        var h = headers[idx] || '';
        return maskValueByKey(h, td.textContent);
      });
    });

    return {
      headers: headers,
      rowCount: allRows.length,
      sampleRows: sampleRows,
    };
  }

  function summarizeNetworkEntry(raw) {
    var urlParts = parseUrlParts(raw.url);
    var entry = {
      transport: raw.transport || 'fetch',
      method: raw.method || 'GET',
      pathname: urlParts.pathname,
      queryKeys: urlParts.queryKeys,
      requestBodyKeys: Array.isArray(raw.requestBodyKeys) ? raw.requestBodyKeys : [],
      status: raw.status,
      contentType: raw.contentType || '',
      timestamp: raw.timestamp || new Date().toISOString(),
      truncated: Boolean(raw.truncated),
      kind: 'other',
    };

    var bodyText = typeof raw.bodyText === 'string' ? raw.bodyText.trim() : '';
    if (!bodyText) {
      entry.kind = 'empty';
      return entry;
    }

    var looksJson =
      /json/i.test(entry.contentType) || bodyText.charAt(0) === '{' || bodyText.charAt(0) === '[';
    if (looksJson) {
      try {
        var parsedJson = JSON.parse(bodyText);
        var candidateArrays = [];
        findCandidateArrays(parsedJson, '$', 0, candidateArrays);
        entry.kind = 'json';
        entry.schema = inferSchema(parsedJson, 0);
        entry.arrayPaths = candidateArrays;
        if (candidateArrays.length === 0) {
          entry.samplePayload = anonymizeJsonValue(parsedJson, '', 0);
        }
        return entry;
      } catch {
        // Fall through to HTML/text summary
      }
    }

    var looksHtml = /html/i.test(entry.contentType) || /<(?:table|tr|td|div|ul|li|span)\b/i.test(bodyText);
    if (looksHtml) {
      try {
        var doc = new DOMParser().parseFromString(bodyText, 'text/html');
        var tables = Array.from(doc.querySelectorAll('table'));
        entry.kind = 'html';
        if (tables.length > 0) {
          entry.htmlTables = tables.slice(0, 3).map(summarizeHtmlTable);
        } else {
          entry.textExcerpt = scrubInlinePii(doc.body ? doc.body.textContent : bodyText).slice(0, 1500);
        }
        return entry;
      } catch {
        // Fall through
      }
    }

    entry.kind = 'text';
    entry.textExcerpt = scrubInlinePii(bodyText).slice(0, 1000);
    return entry;
  }

  function isElementVisible(el) {
    if (!el || typeof el.getClientRects !== 'function') return false;
    if (el.getClientRects().length === 0) return false;
    var style = window.getComputedStyle(el);
    return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
  }

  function detectFrameworkHints() {
    var hints = [];
    if (document.querySelector('[data-reactroot], #root')) hints.push('React');
    if (document.querySelector('[data-v-]') || window.__VUE__) hints.push('Vue');
    if (document.querySelector('[ng-version], [ng-app]')) hints.push('Angular');
    if (document.querySelector('table.dataTable, .dataTables_wrapper')) hints.push('DataTables');
    if (document.querySelector('[wire\\:id], [wire\\:snapshot]')) hints.push('Laravel-Livewire');
    if (document.querySelector('#app[data-page]')) hints.push('Inertia');
    if (document.querySelector('.card, .nav-tabs, .badge, .table')) hints.push('Bootstrap-like');
    if (document.querySelector('[class*="flex"], [class*="rounded-"]')) hints.push('Tailwind-like');
    return hints;
  }

  function extractCellBadges(cellEl) {
    var badgeNodes = cellEl.querySelectorAll(
      '.badge, .label, .tag, .chip, .pill, [class*="badge"], [class*="label-"], [class*="status"]'
    );
    var badges = [];
    badgeNodes.forEach(function (node) {
      var text = cleanSpaces(node.textContent);
      if (text && badges.length < 5) {
        badges.push({
          text: scrubInlinePii(text),
          className: cleanSpaces(node.className).slice(0, 80),
        });
      }
    });
    return badges;
  }

  function inspectTables() {
    var candidates = Array.from(document.querySelectorAll('table, [role="table"], [role="grid"]'));
    var inspected = [];

    for (var tIdx = 0; tIdx < candidates.length; tIdx++) {
      var el = candidates[tIdx];
      if (!isElementVisible(el)) continue;
      // Skip nested layout tables inside another inspected table
      if (el.parentElement && el.parentElement.closest('table, [role="table"], [role="grid"]')) continue;

      var isNativeTable = el.tagName.toLowerCase() === 'table';
      var headers = [];
      var dataRows = [];

      if (isNativeTable) {
        var theadRows = Array.from(el.querySelectorAll(':scope > thead > tr'));
        if (theadRows.length > 0) {
          var lastHeaderRow = theadRows[theadRows.length - 1];
          headers = Array.from(lastHeaderRow.querySelectorAll('th, td')).map(function (c) {
            return cleanSpaces(c.textContent);
          });
        }
        var tbodyRows = Array.from(el.querySelectorAll(':scope > tbody > tr'));
        if (tbodyRows.length === 0) {
          tbodyRows = Array.from(el.querySelectorAll(':scope > tr'));
        }
        if (headers.length === 0 && tbodyRows.length > 0 && tbodyRows[0].querySelector('th')) {
          headers = Array.from(tbodyRows[0].querySelectorAll('th, td')).map(function (c) {
            return cleanSpaces(c.textContent);
          });
          dataRows = tbodyRows.slice(1);
        } else {
          dataRows = tbodyRows;
        }
      } else {
        headers = Array.from(el.querySelectorAll('[role="columnheader"]')).map(function (c) {
          return cleanSpaces(c.textContent);
        });
        dataRows = Array.from(el.querySelectorAll('[role="row"]')).filter(function (row) {
          return row.querySelector('[role="cell"], [role="gridcell"]');
        });
      }

      // Filter out empty "No data" placeholder single-cell rows when counting real rows
      var meaningfulRows = dataRows.filter(function (row) {
        var cells = isNativeTable
          ? Array.from(row.querySelectorAll(':scope > td, :scope > th'))
          : Array.from(row.querySelectorAll('[role="cell"], [role="gridcell"]'));
        return cells.length > 0 && cleanSpaces(row.textContent) !== '';
      });

      if (headers.length === 0 && meaningfulRows.length === 0) continue;

      var categoricalSummary = {};
      for (var rIdx = 0; rIdx < meaningfulRows.length; rIdx++) {
        var row = meaningfulRows[rIdx];
        var cells = isNativeTable
          ? Array.from(row.querySelectorAll(':scope > td, :scope > th'))
          : Array.from(row.querySelectorAll('[role="cell"], [role="gridcell"]'));
        for (var cIdx = 0; cIdx < cells.length; cIdx++) {
          var colHeader = headers[cIdx] || 'col_' + cIdx;
          if (!isCategoricalKey(colHeader)) continue;
          var cellText = cleanSpaces(maskValueByKey(colHeader, cells[cIdx].textContent));
          if (!cellText) continue;
          if (!categoricalSummary[colHeader]) categoricalSummary[colHeader] = [];
          if (
            categoricalSummary[colHeader].indexOf(cellText) === -1 &&
            categoricalSummary[colHeader].length < 40
          ) {
            categoricalSummary[colHeader].push(cellText);
          }
        }
      }

      var sampleRows = meaningfulRows.slice(0, 3).map(function (row) {
        var cells = isNativeTable
          ? Array.from(row.querySelectorAll(':scope > td, :scope > th'))
          : Array.from(row.querySelectorAll('[role="cell"], [role="gridcell"]'));
        return cells.map(function (cell, idx) {
          var colHeader = headers[idx] || '';
          var maskedText = maskValueByKey(colHeader, cell.textContent);
          var badges = extractCellBadges(cell);
          var obj = {
            header: colHeader || 'col_' + idx,
            text: maskedText,
          };
          if (badges.length > 0) obj.badges = badges;
          return obj;
        });
      });

      inspected.push({
        id: el.id || '',
        className: cleanSpaces(el.className).slice(0, 120),
        headers: headers,
        rowCount: meaningfulRows.length,
        sampleRows: sampleRows,
        categoricalSummary: categoricalSummary,
      });
    }

    return inspected;
  }

  function inspectCardsFallback() {
    var groups = [];
    var containers = Array.from(document.querySelectorAll('main, section, .content, .container, .row, ul, div'));
    for (var i = 0; i < containers.length; i++) {
      if (groups.length >= 3) break;
      var parent = containers[i];
      if (!isElementVisible(parent)) continue;
      if (parent.closest('nav, aside, header, footer, .sidebar, .navbar, .menu')) continue;

      var children = Array.from(parent.children).filter(function (ch) {
        return isElementVisible(ch) && cleanSpaces(ch.textContent).length > 15;
      });
      if (children.length < 3) continue;

      var firstSig = children[0].tagName + '|' + cleanSpaces(children[0].className).split(' ').slice(0, 2).join('.');
      var matching = children.filter(function (ch) {
        var sig = ch.tagName + '|' + cleanSpaces(ch.className).split(' ').slice(0, 2).join('.');
        return sig === firstSig;
      });
      if (matching.length < 3) continue;

      var samples = matching.slice(0, 3).map(function (card) {
        var lines = String(card.innerText || card.textContent || '')
          .split(/\r?\n/)
          .map(cleanSpaces)
          .filter(Boolean)
          .slice(0, 8)
          .map(scrubInlinePii);
        return {
          tag: card.tagName.toLowerCase(),
          className: cleanSpaces(card.className).slice(0, 100),
          lines: lines,
        };
      });

      groups.push({
        parentId: parent.id || '',
        parentClass: cleanSpaces(parent.className).slice(0, 100),
        itemCount: matching.length,
        samples: samples,
      });
    }
    return groups;
  }

  function inspectFiltersAndControls() {
    var selects = [];
    Array.from(document.querySelectorAll('select')).forEach(function (sel) {
      if (!isElementVisible(sel)) return;
      var labelText = '';
      if (sel.id) {
        var lbl = document.querySelector('label[for="' + CSS.escape(sel.id) + '"]');
        if (lbl) labelText = cleanSpaces(lbl.textContent);
      }
      if (!labelText && sel.closest('.form-group, .mb-3, label')) {
        var grp = sel.closest('.form-group, .mb-3, label');
        var innerLbl = grp ? grp.querySelector('label') : null;
        if (innerLbl) labelText = cleanSpaces(innerLbl.textContent);
      }
      var options = Array.from(sel.options)
        .slice(0, 40)
        .map(function (opt) {
          return {
            value: opt.value,
            text: scrubInlinePii(opt.textContent),
          };
        });
      selects.push({
        id: sel.id || '',
        name: sel.name || '',
        label: labelText,
        selectedText: sel.selectedOptions && sel.selectedOptions[0] ? scrubInlinePii(sel.selectedOptions[0].textContent) : '',
        options: options,
      });
    });

    var tabs = [];
    Array.from(
      document.querySelectorAll('[role="tab"], .nav-tabs .nav-link, .nav-pills .nav-link, button[aria-selected]')
    ).forEach(function (tab) {
      if (!isElementVisible(tab) || tabs.length >= 30) return;
      var txt = cleanSpaces(tab.textContent);
      if (!txt) return;
      tabs.push({
        text: scrubInlinePii(txt),
        active:
          tab.classList.contains('active') ||
          tab.getAttribute('aria-selected') === 'true',
      });
    });

    return {
      selects: selects,
      tabs: tabs,
    };
  }

  function inspectCurrentFrame() {
    var tables = inspectTables();
    var hasTableRows = tables.some(function (t) {
      return t.rowCount > 0;
    });
    return {
      meta: {
        url: window.location.href,
        pathname: window.location.pathname,
        hash: window.location.hash,
        title: document.title || '',
        isTopFrame: isTopFrame,
        frameworkHints: detectFrameworkHints(),
        iframeCount: document.querySelectorAll('iframe').length,
      },
      domTables: tables,
      domCardsFallback: hasTableRows ? [] : inspectCardsFallback(),
      filtersAndControls: inspectFiltersAndControls(),
      networkRequests: networkLogs.slice(),
    };
  }

  function collectChildFramesInspection(timeoutMs) {
    return new Promise(function (resolve) {
      var iframes = Array.from(document.querySelectorAll('iframe'));
      if (iframes.length === 0) {
        resolve([]);
        return;
      }

      var reqId = 'db_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
      var collected = [];
      var targetWindows = new Set();

      iframes.forEach(function (frame) {
        try {
          if (frame.contentWindow) {
            targetWindows.add(frame.contentWindow);
            frame.contentWindow.postMessage(
              {
                __doctoBridge: true,
                type: 'CHILD_INSPECT_REQUEST',
                requestId: reqId,
              },
              window.location.origin
            );
          }
        } catch {
          // Cross-origin iframe cannot be queried directly
        }
      });

      if (targetWindows.size === 0) {
        resolve([]);
        return;
      }

      var done = false;
      function finish() {
        if (done) return;
        done = true;
        window.removeEventListener('message', onChildReply);
        resolve(collected);
      }

      function onChildReply(event) {
        if (event.origin !== window.location.origin) return;
        if (!targetWindows.has(event.source)) return;
        var data = event.data;
        if (!data || data.__doctoBridge !== true) return;
        if (data.type === 'CHILD_INSPECT_RESPONSE' && data.requestId === reqId) {
          collected.push(data.payload);
          if (collected.length >= targetWindows.size) {
            finish();
          }
        }
      }

      window.addEventListener('message', onChildReply);
      setTimeout(finish, timeoutMs || 400);
    });
  }

  // Listen to same-window network captures & cross-frame inspection messages
  window.addEventListener('message', function (event) {
    if (event.origin !== window.location.origin) return;
    var data = event.data;
    if (!data || data.__doctoBridge !== true) return;

    if (event.source === window) {
      if (data.type === 'PAGE_HOOK_READY') {
        window.postMessage({ __doctoBridge: true, type: 'CONTENT_READY' }, window.location.origin);
        return;
      }
      if (data.type === 'NETWORK_CAPTURE' && data.payload) {
        var summarized = summarizeNetworkEntry(data.payload);
        if (networkLogs.length >= MAX_NETWORK_LOGS) {
          networkLogs.shift();
        }
        networkLogs.push(summarized);
        return;
      }
    }

    if (!isTopFrame && event.source === window.parent) {
      if (data.type === 'CHILD_INSPECT_REQUEST') {
        var childResult = inspectCurrentFrame();
        window.parent.postMessage(
          {
            __doctoBridge: true,
            type: 'CHILD_INSPECT_RESPONSE',
            requestId: data.requestId,
            payload: childResult,
          },
          window.location.origin
        );
      } else if (data.type === 'CHILD_CLEAR_NETWORK') {
        networkLogs = [];
      }
    }
  });

  // Signal page-hook.js that content.js is ready to receive buffered events
  try {
    window.postMessage({ __doctoBridge: true, type: 'CONTENT_READY' }, window.location.origin);
  } catch {
    // Ignore
  }

  // Only top frame responds to popup runtime messages so responses are deterministic
  if (isTopFrame && typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener(function (message, _sender, sendResponse) {
      if (!message || !message.type) return false;

      if (message.type === 'GET_STATUS') {
        var tables = inspectTables();
        sendResponse({
          ok: true,
          url: window.location.href,
          pathname: window.location.pathname,
          title: document.title || '',
          networkCount: networkLogs.length,
          tableCount: tables.length,
        });
        return false;
      }

      if (message.type === 'CLEAR_NETWORK_LOG') {
        networkLogs = [];
        Array.from(document.querySelectorAll('iframe')).forEach(function (frame) {
          try {
            if (frame.contentWindow) {
              frame.contentWindow.postMessage(
                { __doctoBridge: true, type: 'CHILD_CLEAR_NETWORK' },
                window.location.origin
              );
            }
          } catch {
            // Ignore cross-origin iframe
          }
        });
        sendResponse({ ok: true });
        return false;
      }

      if (message.type === 'INSPECT_PAGE') {
        var topSnapshot = inspectCurrentFrame();
        collectChildFramesInspection(400).then(function (childFrames) {
          topSnapshot.childFrames = childFrames;
          sendResponse({
            ok: true,
            snapshot: topSnapshot,
          });
        });
        return true; // Async response
      }

      return false;
    });
  }
})();
