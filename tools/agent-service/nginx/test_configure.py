import tempfile
import unittest
from pathlib import Path
import configure


class Routes(unittest.TestCase):
    def test_post_migration(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for folder in ('conf.d','snippets'):
                (root/folder).mkdir()
            portal=root/'conf.d/portal.conf'
            cache = configure.include('portal-cache.conf')
            portal.write_text("server {\n    listen 443 ssl;\n    server_name bobbycn.cc;\n" +
                              "".join("    location "+name+" {\n        "+cache+"\n    }\n"
                                      for name in ('= /index.html','/'))+"}\n")
            (root/'snippets/portal-cache.conf').write_text(
                'add_header Cloudflare-CDN-Cache-Control $portal_edge_cache always;\n')
            (root/'snippets/blog.conf').write_text(
                'location ^~ /posts/ {\n    alias /opt/bobbycn-writing/releases/20261212-example/live/public/posts/;\n    '+cache+'\n}\n')
            redirect = "server {\n    listen 80;\n    server_name bobbycn.cc;\n    location / {\n        return 301 https://$host$request_uri;\n    }\n}\n"
            portal.write_text(redirect + portal.read_text(), newline="\n")
            generated = configure.outputs(root)
            self.assertTrue(generated[portal].startswith(redirect))
            for path,content in generated.items():
                self.assertNotIn('$block_mac',content)
                path.write_text(content,encoding='utf8',newline='\n')
            self.assertEqual(generated,configure.outputs(root))
            blog = root/'snippets/blog.conf'
            blog.write_text(blog.read_text().replace(configure.include('agent-readiness-cache.conf'),
                'add_header Cache-Control "no-store" always;\n    add_header Cloudflare-CDN-Cache-Control "no-store" always;'),
                newline="\n")
            self.assertEqual(configure.outputs(root)[blog], blog.read_text())
            with self.assertRaises(ValueError):
                configure.target_location(portal.read_text()*2, '/', True)
