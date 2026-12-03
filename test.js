(function(){
  try{
    var sas = (location.protocol === 'https:' ? ';SameSite=Lax;Secure' : ';SameSite=Lax');
    document.cookie = 'lampac_token=1302405c-f6d0-45f3-8168-0fee301f5e1c;path=/;max-age=31536000' + sas;
    document.cookie = 'alpac_token=1302405c-f6d0-45f3-8168-0fee301f5e1c;path=/;max-age=31536000' + sas;
  }catch(e){}
  try{
    localStorage.setItem('lampac_auth_token', '1302405c-f6d0-45f3-8168-0fee301f5e1c');
  }catch(e){}
})();

(function() {
  'use strict';

  // Batch Transcoding — pre-transcode series episodes for instant switching.
  (function(){
    if (!true) return;

    var _batchId = null;
    var _heartbeatTimer = null;

    function startBatch(element, playlist) {
      if (!element.isonline || !playlist || playlist.length < 2) return Promise.resolve(false);

      var episodes = [];
      for (var i = 0; i < Math.min(playlist.length, 20); i++) {
        var ep = playlist[i];
        var url = typeof ep.url === 'string' ? ep.url : '';
        if (!url || /\.(m3u8|mpd)(\?|$)/i.test(url)) continue;
        episodes.push({ url: url, title: ep.title || '', audioIndex: 0 });
      }

      if (episodes.length < 2) return Promise.resolve(false);

      return fetch('/transcoding/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ episodes: episodes, subtitles: true })
      })
      .then(function(resp) {
        if (!resp.ok) return false;
        return resp.json();
      })
      .then(function(data) {
        if (!data || !data.batchId) return false;

        _batchId = data.batchId;

        if (data.episodes) {
          data.episodes.forEach(function(ep) {
            if (ep.playlistUrl && ep.index < playlist.length) {
              playlist[ep.index].url = ep.playlistUrl;
              delete playlist[ep.index].quality;
              delete playlist[ep.index].qualitys;
            }
          });

          var currentIdx = 0;
          for (var j = 0; j < playlist.length; j++) {
            if (playlist[j].url === element.url || playlist[j].title === element.title) {
              currentIdx = j;
              break;
            }
          }
          if (data.episodes[currentIdx] && data.episodes[currentIdx].playlistUrl) {
            element.url = data.episodes[currentIdx].playlistUrl;
            delete element.quality;
            delete element.qualitys;
          }
        }

        stopBatch();
        _heartbeatTimer = setInterval(function() {
          if (_batchId) {
            fetch('/transcoding/batch/' + _batchId + '/heartbeat').catch(function(){});
          }
        }, 10000);

        if (typeof Lampa !== 'undefined' && Lampa.Player && Lampa.Player.listener) {
          Lampa.Player.listener.follow('playlist', function(data) {
            if (_batchId && data && typeof data.position === 'number') {
              fetch('/transcoding/batch/' + _batchId + '/episode/' + data.position, {
                method: 'POST'
              }).then(function(resp) {
                if (!resp.ok) return;
                return resp.json();
              }).then(function(info) {
                if (info && info.playlistUrl) {
                  console.log('[BatchTC] Episode ' + data.position + ' ready:', info.state);
                }
              }).catch(function(){});
            }
          });

          Lampa.Player.listener.follow('destroy', function() {
            stopBatch();
          });
        }

        console.log('[BatchTC] Batch started:', _batchId, 'episodes:', episodes.length);
        return true;
      })
      .catch(function(e) {
        console.warn('[BatchTC] Failed to start batch:', e);
        return false;
      });
    }

    function stopBatch() {
      if (_heartbeatTimer) {
        clearInterval(_heartbeatTimer);
        _heartbeatTimer = null;
      }
      if (_batchId) {
        fetch('/transcoding/batch/' + _batchId + '/stop').catch(function(){});
        _batchId = null;
      }
    }

    window.__batchTranscoding = {
      start: startBatch,
      stop: stopBatch,
      active: function() { return !!_batchId; }
    };
  })();


  var Defined = {
    api: 'lampac',
    localhost: 'https://beta.l-vid.online/',
    apn: ''
  };

  var balansers_with_search;
  
  var unic_id = Lampa.Storage.get('lampac_unic_id', '');
  if (!unic_id) {
    unic_id = (function(){
      function un(raw){ if(!raw) return ''; try{ var p=JSON.parse(raw); if(typeof p==='string'&&p) return p; }catch(e){ if(typeof raw==='string'&&raw) return raw; } return ''; }
      try{ var b=un(localStorage.getItem('lampac_uid_backup')); if(b) return b; }catch(e){}
      try{ var m=document.cookie.match(/(?:^|;\s*)alpac_uid=([^;]*)/); if(m&&m[1]) return decodeURIComponent(m[1]); }catch(e){}
      var u='';
      try{ var c=window.crypto||window.msCrypto; if(c&&c.getRandomValues){ var a=new Uint8Array(6); c.getRandomValues(a); for(var i=0;i<a.length;i++) u+=('0'+a[i].toString(16)).slice(-2); } }catch(e){}
      if(u.length<12) u=(Date.now().toString(36)+Math.random().toString(36).slice(2)+Math.random().toString(36).slice(2)).slice(0,12);
      try{ localStorage.setItem('lampac_uid_backup',u); }catch(e){}
      return u.toLowerCase();
    })();
    Lampa.Storage.set('lampac_unic_id', unic_id);
  }
  
  function getAndroidVersion() {
    if (Lampa.Platform.is('android')) {
      try {
        var current = AndroidJS.appVersion().split('-');
        return parseInt(current.pop());
      } catch (e) {
        return 0;
      }
    } else {
      return 0;
    }
  }

  var hostkey = 'https://beta.l-vid.online'.replace('http://', '').replace('https://', '');

  if (!window.rch_nws || !window.rch_nws[hostkey]) {
    if (!window.rch_nws) window.rch_nws = {};

    window.rch_nws[hostkey] = {
      type: Lampa.Platform.is('android') ? 'apk' : Lampa.Platform.is('tizen') ? 'cors' : undefined,
      startTypeInvoke: false,
      rchRegistry: false,
      apkVersion: getAndroidVersion()
    };
  }

  window.rch_nws[hostkey].typeInvoke = function rchtypeInvoke(host, call) {
    if (!window.rch_nws[hostkey].startTypeInvoke) {
      window.rch_nws[hostkey].startTypeInvoke = true;

      var check = function check(good) {
        window.rch_nws[hostkey].type = Lampa.Platform.is('android') ? 'apk' : good ? 'cors' : 'web';
        call();
      };

      if (Lampa.Platform.is('android') || Lampa.Platform.is('tizen')) check(true);
      else {
        var net = new Lampa.Reguest();
        net.silent('https://beta.l-vid.online'.indexOf(location.host) >= 0 ? 'https://github.com/' : host + '/cors/check', function() {
          check(true);
        }, function() {
          check(false);
        }, false, {
          dataType: 'text'
        });
      }
    } else call();
  };

  window.rch_nws[hostkey].Registry = function RchRegistry(client, startConnection) {
    window.rch_nws[hostkey].typeInvoke('https://beta.l-vid.online', function() {

      client.invoke("RchRegistry", JSON.stringify({
        version: 151,
        host: location.host,
        rchtype: Lampa.Platform.is('android') ? 'apk' : Lampa.Platform.is('tizen') ? 'cors' : (window.rch_nws[hostkey].type || 'web'),
        apkVersion: window.rch_nws[hostkey].apkVersion,
        player: Lampa.Storage.field('player'),
        account_email: Lampa.Storage.get('account_email', ''),
        unic_id: Lampa.Storage.get('lampac_unic_id', ''),
        profile_id: Lampa.Storage.get('lampac_profile_id', ''),
        token: '1302405c-f6d0-45f3-8168-0fee301f5e1c'
      }));

      if (client._shouldReconnect && window.rch_nws[hostkey].rchRegistry) {
        if (startConnection) startConnection();
        return;
      }

      window.rch_nws[hostkey].rchRegistry = true;

      client.on('RchRegistry', function(clientIp) {
        if (startConnection) startConnection();
      });

      client.on("RchClient", function(rchId, url, data, headers, returnHeaders) {
        var network = new Lampa.Reguest();
        
        function sendResult(uri, html) {
          $.ajax({
            url: 'https://beta.l-vid.online/rch/' + uri + '?id=' + rchId,
            type: 'POST',
            data: html,
            async: true,
            cache: false,
            contentType: false,
            processData: false,
            success: function(j) {},
            error: function() {
              client.invoke("RchResult", rchId, '');
            }
          });
        }

        function result(html) {
          if (Lampa.Arrays.isObject(html) || Lampa.Arrays.isArray(html)) {
            html = JSON.stringify(html);
          }

          if (typeof CompressionStream !== 'undefined' && html && html.length > 1000) {
            var compressionStream = new CompressionStream('gzip');
            var encoder = new TextEncoder();
            var readable = new ReadableStream({
              start: function(controller) {
                controller.enqueue(encoder.encode(html));
                controller.close();
              }
            });
            var compressedStream = readable.pipeThrough(compressionStream);
            new Response(compressedStream).arrayBuffer()
              .then(function(compressedBuffer) {
                var compressedArray = new Uint8Array(compressedBuffer);
                if (compressedArray.length > html.length) {
                  sendResult('result', html);
                } else {
                  sendResult('gzresult', compressedArray);
                }
              })
              .catch(function() {
                sendResult('result', html);
              });

          } else {
            sendResult('result', html);
          }
        }

        if (url == 'eval') {
          result(eval(data));
        } else if (url == 'evalrun') {
          eval(data);
        } else if (url == 'ping') {
          result('pong');
        } else {
          network["native"](url, result, function(e) {
            result('');
          }, data, {
            dataType: 'text',
            timeout: 1000 * 8,
            headers: headers,
            returnHeaders: returnHeaders
          });
        }
      });

      client.on('Connected', function(connectionId) {
        window.rch_nws[hostkey].connectionId = connectionId;
      });
      client.on('Closed', function() {});
      client.on('Error', function(err) {});
    });
  };
  window.rch_nws[hostkey].typeInvoke('https://beta.l-vid.online', function() {});

  function rchInvoke(json, call) {
    if (window.nwsClient && window.nwsClient[hostkey] && window.nwsClient[hostkey]._shouldReconnect){
      call();
      return;
    }
    if (!window.nwsClient) window.nwsClient = {};
    if (window.nwsClient[hostkey] && window.nwsClient[hostkey].socket)
      window.nwsClient[hostkey].socket.close();
    window.nwsClient[hostkey] = new NativeWsClient(json.nws, {
      autoReconnect: false
    });
    window.nwsClient[hostkey].on('Connected', function(connectionId) {
      window.rch_nws[hostkey].Registry(window.nwsClient[hostkey], function() {
        call();
      });
    });
    window.nwsClient[hostkey].connect();
  }

  function rchRun(json, call) {
    if (typeof NativeWsClient == 'undefined') {
      Lampa.Utils.putScript(["https://beta.l-vid.online/js/nws-client-es5.js?v18112025"], function() {}, false, function() {
        rchInvoke(json, call);
      }, true);
    } else {
      rchInvoke(json, call);
    }
  }

  function fnv1a(str) {
    var h = 0x811c9dc5;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0).toString(16);
  }

  var device_fp = '';
  try {
    var fp = [];
    fp.push(screen.width + 'x' + screen.height + ':' + screen.availWidth + 'x' + screen.availHeight);
    fp.push(screen.colorDepth || 0);
    fp.push(window.devicePixelRatio || 1);
    fp.push(navigator.hardwareConcurrency || 0);
    fp.push(navigator.deviceMemory || 0);
    fp.push(navigator.maxTouchPoints || 0);
    fp.push(navigator.platform || '');
    fp.push(navigator.language || '');
    fp.push((navigator.languages || []).join(','));
    try { fp.push(Intl.DateTimeFormat().resolvedOptions().timeZone); } catch(e) { fp.push(''); }
    fp.push(new Date().getTimezoneOffset());
    fp.push(Math.tan(-1e300));
    device_fp = fnv1a(fp.join('|||'));
  } catch(e) {}

  function account(url) {
    url = url + '';
    if (url.indexOf('account_email=') == -1) {
      var email = Lampa.Storage.get('account_email');
      if (email) url = Lampa.Utils.addUrlComponent(url, 'account_email=' + encodeURIComponent(email));
    }
    if (url.indexOf('uid=') == -1) {
      var uid = Lampa.Storage.get('lampac_unic_id', '');
      if (uid) url = Lampa.Utils.addUrlComponent(url, 'uid=' + encodeURIComponent(uid));
    }
    if (url.indexOf('token=') == -1) {
      var token = '1302405c-f6d0-45f3-8168-0fee301f5e1c';
      if (!token) {
        try { var m = document.cookie.match(/(?:^|;\s*)lampac_token=([^;]+)/); if (m) token = decodeURIComponent(m[1]); } catch(e) {}
      }
      if (!token) {
        try { token = localStorage.getItem('lampac_auth_token') || ''; } catch(e) {}
      }
      if (token) url = Lampa.Utils.addUrlComponent(url, 'token=' + encodeURIComponent(token));
    }
    if (url.indexOf('fp=') == -1 && device_fp) {
      url = Lampa.Utils.addUrlComponent(url, 'fp=' + encodeURIComponent(device_fp));
    }
    if (url.
