"""Cuts the Brisbane corridor out of an OpenStreetMap extract into tools/brisbane/cache/osm.json.

The Overpass API often refuses cloud machines, so the map is built from BBBike's free Brisbane extract instead
(https://download.bbbike.org/osm/bbbike/Brisbane/, updated weekly). fetch-osm.mjs downloads it and runs this.
Needs pyosmium:  pip install osmium
Map data (c) OpenStreetMap contributors, ODbL 1.0.
"""
import json, os, sys
import osmium

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, 'cache', 'Brisbane.osm.pbf')
OUT = os.path.join(HERE, 'cache', 'osm.json')
# keep in step with geo.mjs BBOX, padded so roads and parks run past the edge of the map
PAD = 0.003
S, W, N, E = -27.4780 - PAD, 153.0120 - PAD, -27.4480 + PAD, 153.0330 + PAD
LINE_KEYS = ('highway', 'railway', 'waterway', 'barrier', 'aerialway', 'man_made', 'natural', 'power')
AREA_KEYS = ('building', 'building:part', 'leisure', 'landuse', 'natural', 'amenity', 'area:highway', 'man_made',
             'water', 'waterway', 'railway', 'highway', 'place', 'tourism', 'historic', 'parking', 'public_transport')
NODE_KEYS = ('natural', 'highway', 'railway', 'public_transport', 'amenity', 'historic', 'tourism', 'leisure', 'barrier')

def inside(lat, lon): return S <= lat <= N and W <= lon <= E
def tags(o): return {t.k: t.v for t in o.tags}

class H(osmium.SimpleHandler):
    def __init__(self):
        super().__init__(); self.ways = []; self.areas = []; self.nodes = []
    def node(self, n):
        if not n.location.valid() or not inside(n.location.lat, n.location.lon): return
        if any(k in n.tags for k in NODE_KEYS):
            self.nodes.append({'id': n.id, 'lat': round(n.location.lat, 7), 'lon': round(n.location.lon, 7), 'tags': tags(n)})
    def way(self, w):
        if not any(k in w.tags for k in LINE_KEYS): return
        try: pts = [(nd.lat, nd.lon) for nd in w.nodes]
        except osmium.InvalidLocationError: return
        if not any(inside(a, b) for a, b in pts): return
        self.ways.append({'id': w.id, 'tags': tags(w), 'nodes': [nd.ref for nd in w.nodes], 'coords': [[round(a, 7), round(b, 7)] for a, b in pts]})
    def area(self, a):
        if not any(k in a.tags for k in AREA_KEYS): return
        polys = []; hit = False
        try:
            for outer in a.outer_rings():
                o = [[round(p.lat, 7), round(p.lon, 7)] for p in outer]
                hit = hit or any(inside(x, y) for x, y in o)
                polys.append({'outer': o, 'inner': [[[round(p.lat, 7), round(p.lon, 7)] for p in inner] for inner in a.inner_rings(outer)]})
        except Exception: return
        if not hit: return
        self.areas.append({'id': a.orig_id(), 'from_way': a.from_way(), 'tags': tags(a), 'polys': polys})

h = H(); h.apply_file(SRC, locations=True)
json.dump({'bbox': [S, W, N, E], 'source': os.path.basename(SRC), 'ways': h.ways, 'areas': h.areas, 'nodes': h.nodes}, open(OUT, 'w'))
print('ways', len(h.ways), 'areas', len(h.areas), 'nodes', len(h.nodes), '->', OUT)
