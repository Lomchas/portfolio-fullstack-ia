#!/usr/bin/env python3
"""Bounded localhost-only synthetic inventory benchmark. No production SLA."""
import argparse
import json
import math
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from test_inventory_vertical import InventoryHarness


def measure(samples=100, workers=4):
    if not 1 <= samples <= 500 or not 1 <= workers <= 8:
        raise ValueError('samples 1–500; workers 1–8')
    with InventoryHarness() as fixture:
        setup=fixture.create_proposal()
        # Repeating an identical command exercises handler, authentication and replay storage.
        # Timings include client/network loopback and queueing; no secrets or IDs in output.
        def once(_):
            started=time.perf_counter()
            status,body=fixture.replay_proposal(setup)
            elapsed=(time.perf_counter()-started)*1000
            return status,body==setup['response'],elapsed
        with ThreadPoolExecutor(max_workers=workers) as pool:
            result=list(pool.map(once,range(samples)))
        expected=setup['status']
        fail=sum(status!=expected or not identical for status,identical,_ in result)
        times=sorted(t for _,_,t in result)
        percentile=lambda p:round(times[max(0,math.ceil(len(times)*p)-1)],3)
        return {'scenario':'synthetic-local-inventory-idempotent-replay', 'samples':samples,'workers':workers,
                'errors_or_non_identical':fail,'p50_ms':percentile(.5),'p95_ms':percentile(.95),'max_ms':round(times[-1],3),
                'python':sys.version.split()[0],'production_sla':False}

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--samples',type=int,default=100);parser.add_argument('--workers',type=int,default=4)
    args=parser.parse_args()
    result=measure(args.samples,args.workers);print(json.dumps(result,ensure_ascii=False))
    raise SystemExit(int(result['errors_or_non_identical']!=0))
