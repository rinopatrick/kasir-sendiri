"""Aggregate migration scaling measurements and fit simple evidence-bound curves.

Stdlib-only analysis for the migration-scaling validation lane. The script is
intentionally conservative: with only three production-scale points it reports
all candidate model extrapolations instead of pretending one model is proven.
"""
import json
import math
import os
from statistics import mean

TARGET_SALES = 2_900_000
PRIMARY_SCALES = [100_000, 250_000, 500_000]
ROOT = os.path.dirname(os.path.abspath(__file__))

T95 = {
    1: 12.7062047364, 2: 4.3026527299, 3: 3.1824463053, 4: 2.7764451052,
    5: 2.5705818356, 6: 2.4469118511, 7: 2.3646242516, 8: 2.3060041352,
    9: 2.262157163, 10: 2.228138852,
}

def load_json(path):
    if not os.path.exists(path):
        return None
    with open(path, encoding='utf-8') as f:
        return json.load(f)

def step_map(doc):
    return {row['name']: row for row in (doc or {}).get('steps', [])}

def tcrit(df):
    if df <= 0:
        return None
    return T95.get(df, 2.0)

def mean_ci_standard(y, s, se_mean, df):
    if s is None or se_mean is None or df <= 0:
        return None
    t = tcrit(df)
    half = t * s * se_mean
    return [y - half, y + half]

def fit_strict(xs, ys, x0):
    xx = sum(x*x for x in xs)
    slope = sum(x*y for x, y in zip(xs, ys)) / xx
    pred = [slope*x for x in xs]
    sse = sum((y-p)**2 for y, p in zip(ys, pred))
    ym = mean(ys)
    sst = sum((y-ym)**2 for y in ys)
    r2 = 1 - sse/sst if sst else 1.0
    df = len(xs)-1
    s = math.sqrt(sse/df) if df > 0 and sse >= 0 else None
    y0 = slope*x0
    ci = None
    if s is not None and df > 0:
        half = tcrit(df)*s*math.sqrt((x0*x0)/xx)
        ci = [y0-half, y0+half]
    return {'model': 'strict_linear_origin', 'slopeMsPerSale': slope, 'r2Arithmetic': r2, 'predictionsMs': pred, 'targetMs': y0, 'targetCi95Ms': ci, 'residualDf': df}

def fit_linear(xs, ys, x0):
    n = len(xs)
    xm, ym = mean(xs), mean(ys)
    sxx = sum((x-xm)**2 for x in xs)
    slope = sum((x-xm)*(y-ym) for x, y in zip(xs, ys))/sxx
    intercept = ym - slope*xm
    pred = [intercept+slope*x for x in xs]
    sse = sum((y-p)**2 for y, p in zip(ys, pred))
    sst = sum((y-ym)**2 for y in ys)
    r2 = 1 - sse/sst if sst else 1.0
    df = n-2
    s = math.sqrt(sse/df) if df > 0 else None
    y0 = intercept+slope*x0
    ci = None
    if s is not None and df > 0:
        se_factor = math.sqrt(1/n + ((x0-xm)**2)/sxx)
        half = tcrit(df)*s*se_factor
        ci = [y0-half, y0+half]
    return {'model': 'linear_intercept', 'interceptMs': intercept, 'slopeMsPerSale': slope, 'r2Arithmetic': r2, 'predictionsMs': pred, 'targetMs': y0, 'targetCi95Ms': ci, 'residualDf': df}

def fit_power(xs, ys, x0):
    lx = [math.log(x) for x in xs]
    ly = [math.log(y) for y in ys]
    n = len(lx)
    xm, ym = mean(lx), mean(ly)
    sxx = sum((x-xm)**2 for x in lx)
    exponent = sum((x-xm)*(y-ym) for x, y in zip(lx, ly))/sxx
    log_coeff = ym - exponent*xm
    coeff = math.exp(log_coeff)
    pred = [coeff*(x**exponent) for x in xs]
    sse_arith = sum((y-p)**2 for y, p in zip(ys, pred))
    yma = mean(ys)
    sst = sum((y-yma)**2 for y in ys)
    r2_arith = 1 - sse_arith/sst if sst else 1.0
    lpred = [log_coeff+exponent*x for x in lx]
    sse_log = sum((y-p)**2 for y, p in zip(ly, lpred))
    lym = mean(ly)
    lsst = sum((y-lym)**2 for y in ly)
    r2_log = 1 - sse_log/lsst if lsst else 1.0
    df = n-2
    y0log = log_coeff + exponent*math.log(x0)
    y0 = math.exp(y0log)
    ci = None
    if df > 0:
        slog = math.sqrt(sse_log/df)
        se_factor = math.sqrt(1/n + ((math.log(x0)-xm)**2)/sxx)
        half = tcrit(df)*slog*se_factor
        ci = [math.exp(y0log-half), math.exp(y0log+half)]
    return {'model': 'power_law_loglog', 'coefficientMs': coeff, 'exponent': exponent, 'r2Arithmetic': r2_arith, 'r2Log': r2_log, 'predictionsMs': pred, 'targetMs': y0, 'targetCi95MsLogSpace': ci, 'residualDf': df}

def fit_all(xs, ys):
    result = {'points': [{'sales': x, 'durationMs': y, 'minutes': y/60000} for x, y in zip(xs, ys)], 'models': {}}
    if len(xs) >= 2:
        result['models']['strict_linear_origin'] = fit_strict(xs, ys, TARGET_SALES)
    if len(xs) >= 3:
        result['models']['linear_intercept'] = fit_linear(xs, ys, TARGET_SALES)
        if all(y > 0 for y in ys):
            result['models']['power_law_loglog'] = fit_power(xs, ys, TARGET_SALES)
    return result

def metric_points(metric, protected=False):
    xs, ys, statuses, dbbytes = [], [], [], []
    for scale in PRIMARY_SCALES:
        if protected:
            doc = load_json(os.path.join(ROOT, f'scale-{scale}-protected-backup.json'))
            row = step_map(doc).get(metric)
        else:
            doc = load_json(os.path.join(ROOT, f'scale-{scale}-measurement.json'))
            row = step_map(doc).get(metric)
        if row is None and metric == 'em6-exact-money-conversion':
            incident = load_json(os.path.join(ROOT, f'scale-{scale}-em6-fatal-oom.json'))
            if incident is not None:
                row = {'durationMs': incident['derivedEm6TimeToFatalOomMs'], 'status': 'fatal-oom-derived'}
        if row is None:
            continue
        xs.append(scale)
        ys.append(float(row['durationMs']))
        statuses.append(row.get('status'))
        detail = row.get('detail') or {}
        dbbytes.append(detail.get('databaseBytes'))
    return xs, ys, statuses, dbbytes

METRICS = {
    'integrity-check-premigration-schema25': 'PRAGMA integrity_check pada copy fixture schema 25',
    'backup-create-copy-sha256': 'backup operator-evidence copy + SHA-256 (tidak encrypted)',
    'backup-verify-restore-copy-integrity': 'verify restore-copy backup operator-evidence',
    'evidence-em6-scale-dependent-real-work': 'satu slice evidence EM6 tanpa quiet floor 120 detik',
    'em6-exact-money-conversion': 'EM6 aktual; pada skala besar ini adalah time-to-failure, bukan successful completion',
    'protected_backup_create': 'protected backup production create (encrypted, signed, cataloged)',
    'protected_backup_verify': 'protected backup production authenticity verify',
}
INTERNAL_NAMES = {
    'protected_backup_create': 'protected-backup-create',
    'protected_backup_verify': 'protected-backup-verify-authenticity',
}

def main():
    metrics = {}
    for key, label in METRICS.items():
        internal = INTERNAL_NAMES.get(key, key)
        xs, ys, statuses, dbbytes = metric_points(internal, protected=key.startswith('protected_backup_'))
        fitted = fit_all(xs, ys) if len(xs) >= 2 else {'points': [{'sales': x, 'durationMs': y, 'minutes': y/60000} for x, y in zip(xs, ys)], 'models': {}}
        fitted['label'] = label
        fitted['stepStatuses'] = statuses
        fitted['observedScaleCount'] = len(xs)
        metrics[key] = fitted
    derived = {'method': 'evidence floor = 5 x one measured EM6 evidence slice + fixed quiet floor; excludes positive drill overhead in EM9/EM10 and all migration/backup work, so it is a lower bound rather than a completion estimate', 'scenarios': {}}
    evmodels = metrics.get('evidence-em6-scale-dependent-real-work', {}).get('models', {})
    em6models = metrics.get('em6-exact-money-conversion', {}).get('models', {})
    for name, model in evmodels.items():
        evidence_floor = 5*model['targetMs'] + 5*120_000
        row = {
            'oneEvidenceSliceTargetMinutes': model['targetMs']/60000,
            'evidenceFiveSlicesPlusQuietLowerBoundMinutes': evidence_floor/60000,
        }
        if name in em6models:
            row['plusEm6TimeToFailureLowerBoundMinutes'] = (evidence_floor + em6models[name]['targetMs'])/60000
        derived['scenarios'][name] = row
    out = {
        'analysisFormatVersion': 1,
        'lane': 'migration-scaling-curve-2026-12',
        'targetSales': TARGET_SALES,
        'primaryScales': PRIMARY_SCALES,
        'fixedQuietFloorMs': 5*120_000,
        'statisticalCaveat': 'Only three primary scale points are required/available. Mean-confidence intervals with residual df=1 are extremely wide and the data cannot conclusively distinguish linear from power-law scaling; report model envelopes rather than a single false-precision estimate.',
        'metrics': metrics,
        'derivedWindowLowerBounds': derived,
    }
    path = os.path.join(ROOT, 'scaling-analysis.json')
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(out, f, indent=2)
        f.write('\n')
    print(json.dumps({'status': 'pass', 'outPath': path, 'metrics': sorted(metrics)}))

if __name__ == '__main__':
    main()
