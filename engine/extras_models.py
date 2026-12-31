import urllib.parse
import urllib.request
from pathlib import Path

def folder():
    home = Path.home()
    base = home / 'Downloads' if (home / 'Downloads').is_dir() else home
    return base / 'Vice Versa models'

def opener(url, proxy=''):
    import curlshim
    chosen, _mode = system_proxy(url, proxy)
    return urllib.request.build_opener(urllib.request.HTTPSHandler(context=curlshim.tls_context()),
                                       urllib.request.ProxyHandler({'https': chosen, 'http': chosen} if chosen else {}))

def system_proxy(url, configured):
    if configured:
        return configured, 'configured'
    proxies = urllib.request.getproxies()
    host = urllib.parse.urlsplit(url).hostname or ''
    if urllib.request.proxy_bypass(host):
        return '', 'none'
    proxy = proxies.get('https')
    return (proxy or '', 'system' if proxy else 'environment' if proxies.get('all') else 'none')
