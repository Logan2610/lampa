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
  // Injected into online.js via {batch-transcoding} template variable.
  // Works with ExoPlayer and any player — replaces episode URLs with HLS playlists.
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

        // Replace URLs in playlist with transcoded HLS playlists where available
        if (data.episodes) {
          data.episodes.forEach(function(ep) {
            if (ep.playlistUrl && ep.index < playlist.length) {
              // For ExoPlayer: replace URL with HLS playlist (method:"play")
              playlist[ep.index].url = ep.playlistUrl;
              // Remove quality map — transcoded stream is single quality
              delete playlist[ep.index].quality;
              delete playlist[ep.index].qualitys;
            }
          });

          // Also update main element if it's the first episode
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

        // Start heartbeat
        stopBatch();
        _heartbeatTimer = setInterval(function() {
          if (_batchId) {
            fetch('/transcoding/batch/' + _batchId + '/heartbeat').catch(function(){});
          }
        }, 10000);

        // Listen for episode changes to notify server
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

    // Expose globally for player-inner.js integration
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
          console.log('RCH', url, data);
          result(eval(data));
        } else if (url == 'evalrun') {
          console.log('RCH', url, data);
          eval(data);
        } else if (url == 'ping') {
          result('pong');
        } else {
          console.log('RCH', url);
          network["native"](url, result, function(e) {
            console.log('RCH', 'result empty, ' + e.status);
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
        console.log('RCH', 'ConnectionId: ' + connectionId);
        window.rch_nws[hostkey].connectionId = connectionId;
      });
      client.on('Closed', function() {
        console.log('RCH', 'Connection closed');
      });
      client.on('Error', function(err) {
        console.log('RCH', 'error:', err);
      });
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

  // FNV-1a hash for device fingerprint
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
    if (url.indexOf('nws_id=') == -1 && window.rch_nws && window.rch_nws[hostkey]) {
      var nws_id = window.rch_nws[hostkey].connectionId || Lampa.Storage.get('lampac_nws_id', '');
      if (nws_id) url = Lampa.Utils.addUrlComponent(url, 'nws_id=' + encodeURIComponent(nws_id));
    }
    return url;
  }
  
  function lampacAuthHeaders() {
    var names = ['alpac_token', 'lampac_token'];
    var tok = '1302405c-f6d0-45f3-8168-0fee301f5e1c';
    try {
      if (Lampa && Lampa.Storage) {
        for (var i = 0; i < names.length && !tok; i++) tok = Lampa.Storage.get(names[i], '') || '';
        if (!tok) tok = Lampa.Storage.get('lampac_auth_token', '') || '';
      }
    } catch (e) {}
    if (!tok) {
      try { tok = localStorage.getItem('lampac_auth_token') || ''; } catch (e) {}
    }
    if (!tok) {
      try {
        for (var j = 0; j < names.length && !tok; j++) {
          var re = new RegExp('(?:^|;\\s*)' + names[j] + '=([^;]*)');
          var m = document.cookie.match(re);
          if (m && m[1]) tok = decodeURIComponent(m[1]);
        }
      } catch (e) {}
    }
    if (!tok) return {};
    return {'X-Lampac-Token': tok, 'X-Alpac-Token': tok};
  }

  var Network = Lampa.Reguest;

  function component(object) {
    var network = new Network();
    var scroll = new Lampa.Scroll({
      mask: true,
      over: true
    });
    var files = new Lampa.Explorer(object);
    var filter = new Lampa.Filter(object);
    var sources = {};
    var last;
    var source;
    var balanser;
    var initialized;
    var balanser_timer;
    var images = [];
    var number_of_requests = 0;
    var number_of_requests_timer;
    var life_wait_times = 0;
    var life_wait_timer;
    var filter_sources = {};
    var filter_translate = {
      season: Lampa.Lang.translate('torrent_serial_season'),
      voice: Lampa.Lang.translate('torrent_parser_voice'),
      source: Lampa.Lang.translate('settings_rest_source')
    };
    var filter_find = {
      season: [],
      voice: []
    };
    
    if (balansers_with_search == undefined) {
      network.timeout(10000);
      network.silent(account('https://beta.l-vid.online/lite/withsearch'), function(json) {
        balansers_with_search = json;
      }, function() {
          balansers_with_search = [];
      });
    }
    
    function balanserName(j) {
      var bals = j.balanser;
      var name = j.name.split(' ')[0];
      return (bals || name).toLowerCase();
    }

    function lampacBalanserRename(key, def) {
      try {
        var seen = Lampa.Storage.get('lampac_balansers_seen', {});
        if (seen[key] !== def) { seen[key] = def; Lampa.Storage.set('lampac_balansers_seen', seen); }
        var pid = String(Lampa.Storage.get('lampac_profile_id', '') || '');
        var all = Lampa.Storage.get('lampac_balanser_names', {});
        var map = all[pid] || {};
        var custom = map[key];
        return (custom && String(custom).trim()) ? custom : def;
      } catch (e) { return def; }
    }
    
    function clarificationSearchAdd(value){
        var id = Lampa.Utils.hash(object.movie.number_of_seasons ? object.movie.original_name : object.movie.original_title);
        var all = Lampa.Storage.get('clarification_search','{}');
        all[id] = value;
        Lampa.Storage.set('clarification_search',all);
    }
    
    function clarificationSearchDelete(){
        var id = Lampa.Utils.hash(object.movie.number_of_seasons ? object.movie.original_name : object.movie.original_title);
        var all = Lampa.Storage.get('clarification_search','{}');
        delete all[id];
        Lampa.Storage.set('clarification_search',all);
    }
    
    function clarificationSearchGet(){
        var id = Lampa.Utils.hash(object.movie.number_of_seasons ? object.movie.original_name : object.movie.original_title);
        var all = Lampa.Storage.get('clarification_search','{}');
        return all[id];
    }
    
    this.initialize = function() {
      var _this = this;
      this.loading(true);
      filter.onSearch = function(value) {
        clarificationSearchAdd(value);
        Lampa.Activity.replace({
          search: value,
          clarification: true,
          similar: true
        });
      };
      filter.onBack = function() {
        _this.start();
      };
      filter.render().find('.selector').on('hover:enter', function() {
        clearInterval(balanser_timer);
      });
      filter.render().find('.filter--search').appendTo(filter.render().find('.torrent-filter'));
      filter.onSelect = function(type, a, b) {
        if (type == 'filter') {
          if (a.reset) {
            clarificationSearchDelete();
            _this.replaceChoice({
              season: 0,
              voice: 0,
              voice_url: '',
              voice_name: ''
            });
            setTimeout(function() {
              Lampa.Select.close();
              Lampa.Activity.replace({
                  clarification: 0,
                  similar: 0
              });
            }, 10);
          } else {
            var url = filter_find[a.stype][b.index].url;
            var choice = _this.getChoice();
            if (a.stype == 'voice') {
              choice.voice_name = filter_find.voice[b.index].title;
              choice.voice_url = url;
            }
            choice[a.stype] = b.index;
            _this.saveChoice(choice);
            _this.reset();
            _this.request(url);
            setTimeout(Lampa.Select.close, 10);
          }
        } else if (type == 'sort') {
          Lampa.Select.close();
          object.lampac_custom_select = a.source;
          _this.changeBalanser(a.source);
        }
      };
      if (filter.addButtonBack) filter.addButtonBack();
      filter.render().find('.filter--sort span').text(Lampa.Lang.translate('lampac_balanser'));
      scroll.body().addClass('torrent-list');
      files.appendFiles(scroll.render());
      files.appendHead(filter.render());
      scroll.minus(files.render().find('.explorer__files-head'));
      scroll.body().append(Lampa.Template.get('lampac_content_loading'));
      Lampa.Controller.enable('content');
      this.loading(false);
      if(object.balanser){
          files.render().find('.filter--search').remove();
          sources = {};
          sources[object.balanser] = {name: object.balanser};
          balanser = object.balanser;
          filter_sources = [];
          
          return network["native"](account(object.url.replace('rjson=','nojson=')), this.parse.bind(this), function(){
              files.render().find('.torrent-filter').remove();
              _this.empty();
          }, false, {
            dataType: 'text',
            headers: Object.assign({'X-Kit-AesGcm': Lampa.Storage.get('aesgcmkey', '')}, lampacAuthHeaders())
          });
      } 
      this.externalids().then(function() {
        return _this.createSource();
      }).then(function(json) {
        if (!balansers_with_search.find(function(b) {
            return balanser.slice(0, b.length) == b;
          })) {
          filter.render().find('.filter--search').addClass('hide');
        }
        _this.search();
      })["catch"](function(e) {
        _this.noConnectToServer(e);
      });
    };
    this.rch = function(json, noreset) {
      var _this2 = this;
      rchRun(json, function() {
        if (!noreset) _this2.find();
        else noreset();
      });
    };
    this.externalids = function() {
      return new Promise(function(resolve, reject) {
        if (!object.movie.imdb_id || !object.movie.kinopoisk_id) {
          var query = [];
          query.push('id=' + encodeURIComponent(object.movie.id));
          query.push('serial=' + (object.movie.name ? 1 : 0));
          if (object.movie.imdb_id) query.push('imdb_id=' + (object.movie.imdb_id || ''));
          if (object.movie.kinopoisk_id) query.push('kinopoisk_id=' + (object.movie.kinopoisk_id || ''));
          var url = Defined.localhost + 'externalids?' + query.join('&');
          network.timeout(10000);
          network.silent(account(url), function(json) {
            for (var name in json) {
              object.movie[name] = json[name];
            }
            resolve();
          }, function() {
            resolve();
          }, false, {
            headers: Object.assign({'X-Kit-AesGcm': Lampa.Storage.get('aesgcmkey', '')}, lampacAuthHeaders())
          });
        } else resolve();
      });
    };
    this.updateBalanser = function(balanser_name) {
      var last_select_balanser = Lampa.Storage.cache('online_last_balanser', 3000, {});
      if (!last_select_balanser || typeof last_select_balanser !== 'object') last_select_balanser = {};
      last_select_balanser[object.movie.id] = balanser_name;
      Lampa.Storage.set('online_last_balanser', last_select_balanser);
    };
    this.changeBalanser = function(balanser_name) {
      this.updateBalanser(balanser_name);
      Lampa.Storage.set('online_balanser', balanser_name);
      Lampa.Storage.set('active_balanser', balanser_name);
      var to = this.getChoice(balanser_name);
      var from = this.getChoice();
      if (from.voice_name) to.voice_name = from.voice_name;
      this.saveChoice(to, balanser_name);
      if (sources[balanser_name] && sources[balanser_name].url) {
        balanser = balanser_name;
        source = sources[balanser_name].url;
        this.reset();
        this.find();
        return;
      }
      Lampa.Activity.replace();
    };
    this.requestParams = function(url) {
      var query = [];
      var card_source = object.movie.source || 'tmdb';
      query.push('id=' + encodeURIComponent(object.movie.id));
      if (object.movie.imdb_id) query.push('imdb_id=' + (object.movie.imdb_id || ''));
      if (object.movie.kinopoisk_id) query.push('kinopoisk_id=' + (object.movie.kinopoisk_id || ''));
      if (object.movie.tmdb_id) query.push('tmdb_id=' + (object.movie.tmdb_id || ''));
      query.push('title=' + encodeURIComponent(object.clarification ? object.search : object.movie.title || object.movie.name));
      query.push('original_title=' + encodeURIComponent(object.movie.original_title || object.movie.original_name));
      query.push('serial=' + (object.movie.name ? 1 : 0));
      query.push('original_language=' + (object.movie.original_language || ''));
      query.push('year=' + ((object.movie.release_date || object.movie.first_air_date || '0000') + '').slice(0, 4));
      query.push('source=' + card_source);
      query.push('clarification=' + (object.clarification ? 1 : 0));
      query.push('similar=' + (object.similar ? true : false));
      query.push('rchtype=' + (((window.rch_nws && window.rch_nws[hostkey]) ? window.rch_nws[hostkey].type : (window.rch && window.rch[hostkey]) ? window.rch[hostkey].type : '') || ''));
      if (Lampa.Storage.get('account_email', '')) query.push('cub_id=' + Lampa.Utils.hash(Lampa.Storage.get('account_email', '')));
      return url + (url.indexOf('?') >= 0 ? '&' : '?') + query.join('&');
    };
    this.getLastChoiceBalanser = function() {
      var last_select_balanser = Lampa.Storage.cache('online_last_balanser', 3000, {});
      if (last_select_balanser[object.movie.id]) {
        return last_select_balanser[object.movie.id];
      } else {
        return Lampa.Storage.get('online_balanser', filter_sources.length ? filter_sources[0] : '');
      }
    };
    this.startSource = function(json) {
      return new Promise(function(resolve, reject) {
        json.forEach(function(j) {
          var name = balanserName(j);
          sources[name] = {
            url: j.url,
            name: lampacBalanserRename(name, j.name),
            show: typeof j.show == 'undefined' ? true : j.show
          };
        });
        filter_sources = Lampa.Arrays.getKeys(sources);
        if (filter_sources.length) {
          var last_select_balanser = Lampa.Storage.cache('online_last_balanser', 3000, {});
          if (last_select_balanser[object.movie.id]) {
            balanser = last_select_balanser[object.movie.id];
          } else {
            balanser = Lampa.Storage.get('online_balanser', filter_sources[0]);
          }
          if (!sources[balanser]) balanser = filter_sources[0];
          if (!sources[balanser].show && !object.lampac_custom_select) balanser = filter_sources[0];
          source = sources[balanser].url;
          Lampa.Storage.set('active_balanser', balanser);
          resolve(json);
        } else {
          reject();
        }
      });
    };
    this.lifeSource = function() {
      var _this3 = this;
      return new Promise(function(resolve, reject) {
        var url = _this3.requestParams(Defined.localhost + 'lifeevents?memkey=' + (_this3.memkey || ''));
        var red = false;
        var gou = function gou(json, any) {
          if (json.accsdb) return reject(json);
          var last_balanser = _this3.getLastChoiceBalanser();
          if (!red) {
            var _filter = json.online.filter(function(c) {
              return any ? c.show : c.show && c.name.toLowerCase() == last_balanser;
            });
            if (_filter.length) {
              red = true;
              resolve(json.online.filter(function(c) {
                return c.show;
              }));
            } else if (any) {
              reject();
            }
          }
        };
        var fin = function fin(call) {
          network.timeout(3000);
          network.silent(account(url), function(json) {
            life_wait_times++;
            if (!json || !Array.isArray(json.online)) {
              if (life_wait_times > 15) { reject(); return; }
              life_wait_timer = setTimeout(fin, 1000);
              return;
            }
            filter_sources = [];
            sources = {};
            json.online.forEach(function(j) {
              var name = balanserName(j);
              sources[name] = {
                url: j.url,
                name: lampacBalanserRename(name, j.name),
                show: typeof j.show == 'undefined' ? true : j.show
              };
            });
            filter_sources = Lampa.Arrays.getKeys(sources);
            filter.set('sort', filter_sources.map(function(e) {
              return {
                title: sources[e].name,
                source: e,
                selected: e == balanser,
                ghost: !sources[e].show
              };
            }));
            filter.chosen('sort', [sources[balanser] ? sources[balanser].name : balanser]);
            gou(json);
            var lastb = _this3.getLastChoiceBalanser();
            if (life_wait_times > 15 || json.ready) {
              filter.render().find('.lampac-balanser-loader').remove();
              gou(json, true);
            } else if (!red && sources[lastb] && sources[lastb].show) {
              gou(json, true);
              life_wait_timer = setTimeout(fin, 1000);
            } else {
              life_wait_timer = setTimeout(fin, 1000);
            }
          }, function() {
            life_wait_times++;
            if (life_wait_times > 15) {
              reject();
            } else {
              life_wait_timer = setTimeout(fin, 1000);
            }
          }, false, {
            headers: Object.assign({'X-Kit-AesGcm': Lampa.Storage.get('aesgcmkey', '')}, lampacAuthHeaders())
          });
        };
        fin();
      });
    };
    this.createSource = function() {
      var _this4 = this;
      return new Promise(function(resolve, reject) {
        var url = _this4.requestParams(Defined.localhost + 'lite/events?life=true');
        network.timeout(15000);
        network.silent(account(url), function(json) {
          if (json.accsdb) return reject(json);
          if (json.life) {
            _this4.memkey = json.memkey;
            if (json.title) {
              if (object.movie.name) object.movie.name = json.title;
              if (object.movie.title) object.movie.title = json.title;
            }
            filter.render().find('.filter--sort').append('<span class="lampac-balanser-loader" style="width: 1.2em; height: 1.2em; margin-top: 0; background: url(./img/loader.svg) no-repeat 50% 50%; background-size: contain; margin-left: 0.5em"></span>');
            _this4.lifeSource().then(_this4.startSource).then(resolve)["catch"](reject);
          } else {
            _this4.startSource(json).then(resolve)["catch"](reject);
          }
        }, reject, false, {
            headers: Object.assign({'X-Kit-AesGcm': Lampa.Storage.get('aesgcmkey', '')}, lampacAuthHeaders())
          });
      });
    };
    this.create = function() {
      return this.render();
    };
    this.search = function() {
      this.filter({
        source: filter_sources
      }, this.getChoice());
      this.find();
    };
    this.find = function() {
      this.request(this.requestParams(source));
    };
    this.request = function(url) {
      number_of_requests++;
      if (number_of_requests < 10) {
        network["native"](account(url), this.parse.bind(this), this.doesNotAnswer.bind(this), false, {
          dataType: 'text',
          headers: Object.assign({'X-Kit-AesGcm': Lampa.Storage.get('aesgcmkey', '')}, lampacAuthHeaders())
        });
        clearTimeout(number_of_requests_timer);
        number_of_requests_timer = setTimeout(function() {
          number_of_requests = 0;
        }, 4000);
      } else this.empty();
    };
    this.parseJsonDate = function(str, name) {
      try {
        var html = $('<div>' + str + '</div>');
        var elems = [];
        html.find(name).each(function() {
          var item = $(this);
          var data = JSON.parse(item.attr('data-json'));
          var season = item.attr('s');
          var episode = item.attr('e');
          var text = item.text();
          if (!object.movie.name) {
            if (text.match(/\d+p/i)) {
              if (!data.quality) {
                data.quality = {};
                data.quality[text] = data.url;
              }
              text = object.movie.title;
            }
            if (text == 'По умолчанию') {
              text = object.movie.title;
            }
          }
          if (episode) data.episode = parseInt(episode);
          if (season) data.season = parseInt(season);
          if (text) data.text = text;
          data.active = item.hasClass('active');
          elems.push(data);
        });
        return elems;
      } catch (e) {
        return [];
      }
    };
    this.getFileUrl = function(file, call, waiting_rch) {
      var _this = this;
      if(Lampa.Storage.field('player') !== 'inner' && file.stream && Lampa.Platform.is('apple')){
          var newfile = Lampa.Arrays.clone(file);
          newfile.method = 'play';
          newfile.url = file.stream;
          call(newfile, {});
      }
      else if (file.method == 'play') call(file, {});
      else if (file.method ==