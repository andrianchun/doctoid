(function () {
  'use strict';

  if (window.__DOCTOBRIDGE_HOOKED__) return;
  window.__DOCTOBRIDGE_HOOKED__ = true;

  var MAX_BODY_CHARS = 307200; // 300 KB
  var MAX_BUFFER_EVENTS = 60;
  var STATIC_EXT_RE = /\.(js|mjs|css|png|jpe?g|gif|svg|webp|woff2?|ttf|eot|ico|map|mp3|mp4|webm|pdf)$/i;

  var contentReady = false;
  var eventBuffer = [];

  function isStaticAsset(rawUrl) {
    try {
      var parsed = new URL(String(rawUrl || ''), window.location.href);
      return STATIC_EXT_RE.test(parsed.pathname);
    } catch {
      return false;
    }
  }

  function collectObjectKeys(obj, prefix, depth, out) {
    if (!obj || typeof obj !== 'object' || depth > 2 || out.length >= 40) return;
    if (Array.isArray(obj)) {
      if (obj.length > 0 && typeof obj[0] === 'object' && obj[0] !== null) {
        collectObjectKeys(obj[0], prefix ? prefix + '[]' : '[]', depth + 1, out);
      }
      return;
    }
    var keys = Object.keys(obj);
    for (var i = 0; i < keys.length; i++) {
      if (out.length >= 40) break;
      var k = keys[i];
      var fullKey = prefix ? prefix + '.' + k : k;
      if (out.indexOf(fullKey) === -1) out.push(fullKey);
      var val = obj[k];
      if (val && typeof val === 'object') {
        collectObjectKeys(val, fullKey, depth + 1, out);
      }
    }
  }

  function extractRequestBodyKeys(body) {
    var keys = [];
    if (body == null) return keys;
    try {
      if (typeof FormData !== 'undefined' && body instanceof FormData) {
        body.forEach(function (_val, key) {
          if (keys.indexOf(key) === -1 && keys.length < 40) keys.push(key);
        });
        return keys;
      }
      if (typeof URLSearchParams !== 'undefined' && body instanceof URLSearchParams) {
        body.forEach(function (_val, key) {
          if (keys.indexOf(key) === -1 && keys.length < 40) keys.push(key);
        });
        return keys;
      }
      if (typeof body === 'string') {
        var trimmed = body.trim();
        if (trimmed.charAt(0) === '{' || trimmed.charAt(0) === '[') {
          try {
            var parsed = JSON.parse(trimmed);
            collectObjectKeys(parsed, '', 0, keys);
            return keys;
          } catch {
            // Fall through to URL-encoded check
          }
        }
        if (trimmed.indexOf('=') !== -1) {
          var params = new URLSearchParams(trimmed);
          params.forEach(function (_val, key) {
            if (keys.indexOf(key) === -1 && keys.length < 40) keys.push(key);
          });
          return keys;
        }
      }
    } catch {
      // Never fail page requests
    }
    return keys;
  }

  function postToContent(payload) {
    try {
      window.postMessage(
        {
          __doctoBridge: true,
          type: 'NETWORK_CAPTURE',
          payload: payload,
        },
        window.location.origin
      );
    } catch {
      // Ignore postMessage issues on opaque origins
    }
  }

  function emitCapture(payload) {
    if (contentReady) {
      postToContent(payload);
      return;
    }
    if (eventBuffer.length >= MAX_BUFFER_EVENTS) {
      eventBuffer.shift();
    }
    eventBuffer.push(payload);
  }

  function flushBuffer() {
    while (eventBuffer.length > 0) {
      postToContent(eventBuffer.shift());
    }
  }

  window.addEventListener('message', function (event) {
    if (event.source !== window) return;
    if (event.origin !== window.location.origin) return;
    var data = event.data;
    if (!data || data.__doctoBridge !== true) return;
    if (data.type === 'CONTENT_READY') {
      contentReady = true;
      flushBuffer();
    }
  });

  // Notify content.js if it already loaded before page-hook.js
  try {
    window.postMessage(
      {
        __doctoBridge: true,
        type: 'PAGE_HOOK_READY',
      },
      window.location.origin
    );
  } catch {
    // Ignore
  }

  // 1. Wrap window.fetch non-destructively
  if (typeof window.fetch === 'function') {
    var originalFetch = window.fetch;
    window.fetch = function (input, init) {
      var url = '';
      var method = 'GET';
      var requestBodyKeys = [];
      try {
        if (typeof Request !== 'undefined' && input instanceof Request) {
          url = input.url || '';
          method = (init && init.method) || input.method || 'GET';
        } else {
          url = String(input || '');
          method = (init && init.method) || 'GET';
        }
        method = String(method).toUpperCase();
        if (init && init.body !== undefined) {
          requestBodyKeys = extractRequestBodyKeys(init.body);
        }
      } catch {
        // Ignore metadata extraction errors
      }

      var fetchPromise = originalFetch.apply(this, arguments);
      if (!url || isStaticAsset(url)) {
        return fetchPromise;
      }

      fetchPromise.then(
        function (response) {
          try {
            if (!response || typeof response.clone !== 'function') return;
            var contentType = '';
            try {
              contentType = response.headers ? response.headers.get('content-type') || '' : '';
            } catch {
              contentType = '';
            }
            var status = response.status;
            var cloned = response.clone();
            cloned
              .text()
              .then(function (text) {
                var raw = typeof text === 'string' ? text : '';
                var truncated = raw.length > MAX_BODY_CHARS;
                var bodyText = truncated ? raw.slice(0, MAX_BODY_CHARS) : raw;
                emitCapture({
                  transport: 'fetch',
                  method: method,
                  url: url,
                  status: status,
                  contentType: contentType,
                  timestamp: new Date().toISOString(),
                  requestBodyKeys: requestBodyKeys,
                  bodyText: bodyText,
                  truncated: truncated,
                });
              })
              .catch(function () {
                // Ignore clone read failure (e.g. opaque or aborted)
              });
          } catch {
            // Never interfere with caller response
          }
        },
        function () {
          // Network failure on page side - leave untouched
        }
      );

      return fetchPromise;
    };
  }

  // 2. Wrap XMLHttpRequest non-destructively
  if (typeof XMLHttpRequest !== 'undefined' && XMLHttpRequest.prototype) {
    var xhrMeta = new WeakMap();
    var origOpen = XMLHttpRequest.prototype.open;
    var origSend = XMLHttpRequest.prototype.send;

    XMLHttpRequest.prototype.open = function (method, url) {
      try {
        xhrMeta.set(this, {
          method: String(method || 'GET').toUpperCase(),
          url: String(url || ''),
          requestBodyKeys: [],
        });
      } catch {
        // Ignore
      }
      return origOpen.apply(this, arguments);
    };

    XMLHttpRequest.prototype.send = function (body) {
      var xhr = this;
      try {
        var meta = xhrMeta.get(xhr);
        if (meta && meta.url && !isStaticAsset(meta.url)) {
          meta.requestBodyKeys = extractRequestBodyKeys(body);
          xhr.addEventListener(
            'load',
            function () {
              try {
                var rt = xhr.responseType;
                var raw = '';
                if (rt === '' || rt === 'text') {
                  raw = typeof xhr.responseText === 'string' ? xhr.responseText : '';
                } else if (rt === 'json' && xhr.response !== undefined) {
                  raw = JSON.stringify(xhr.response);
                } else {
                  return;
                }
                var contentType = '';
                try {
                  contentType = xhr.getResponseHeader('content-type') || '';
                } catch {
                  contentType = '';
                }
                var truncated = raw.length > MAX_BODY_CHARS;
                var bodyText = truncated ? raw.slice(0, MAX_BODY_CHARS) : raw;
                emitCapture({
                  transport: 'xhr',
                  method: meta.method,
                  url: xhr.responseURL || meta.url,
                  status: xhr.status,
                  contentType: contentType,
                  timestamp: new Date().toISOString(),
                  requestBodyKeys: meta.requestBodyKeys,
                  bodyText: bodyText,
                  truncated: truncated,
                });
              } catch {
                // Ignore XHR read error
              }
            },
            { once: true }
          );
        }
      } catch {
        // Never block XHR
      }
      return origSend.apply(this, arguments);
    };
  }
})();
