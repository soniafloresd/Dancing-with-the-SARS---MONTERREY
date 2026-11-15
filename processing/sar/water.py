"""Small, explicit experimental surface-water classifier for RTC power data."""
import numpy as np
from scipy.ndimage import binary_dilation, median_filter, label
from skimage.feature import canny
from skimage.filters import threshold_otsu
from skimage.morphology import remove_small_objects


def power_to_db(power, nodata=-32768):
    """Nonpositive, nonfinite and nodata samples are invalid, never water."""
    values = np.asarray(power, dtype=np.float32)
    valid = np.isfinite(values) & (values > 0) & (values != nodata)
    db = np.full(values.shape, np.nan, dtype=np.float32)
    db[valid] = 10 * np.log10(values[valid])
    return db, valid


def area_km2(mask, transform):
    """Area for a projected metre grid; caller must verify CRS units."""
    pixel_area = abs(transform.a * transform.e - transform.b * transform.d)
    return float(np.count_nonzero(mask) * pixel_area / 1e6)


def classify_water(power, aoi, pixel_spacing=10, nodata=-32768):
    db, valid = power_to_db(power, nodata)
    eligible = valid & aoi
    count = int(np.count_nonzero(eligible))
    flags = ['experimental_algorithm', 'independent_validation_pending',
             'wind_shadow_dark_soil_not_fully_corrected', 'dominant_connected_pool_only']
    details = {'algorithm': 'constrained-edge-otsu-dominant-pool-v2', 'inputUnits': 'gamma0_linear',
               'thresholdUnits': 'dB', 'initialThresholdDb': -16,
               'edgeBufferMeters': 150, 'medianFilterPixels': 3,
               'minimumComponentPixels': 9, 'validPixelCount': count}
    if count < 100:
        return np.zeros_like(aoi, dtype=bool), valid, db, dict(details, failed=True, flags=flags + ['insufficient_valid_pixels'])
    # The power-domain median preserves the original invalid mask.
    filled = np.where(valid, power, np.nanmedian(power[valid]))
    filtered_db, _ = power_to_db(median_filter(filled, size=3))
    edges = canny((filtered_db < -16) & eligible, sigma=1)
    edge_zone = binary_dilation(edges, iterations=max(1, round(150 / pixel_spacing))) & eligible
    sample = filtered_db[edge_zone]
    if sample.size < 100:
        sample = filtered_db[eligible]
        flags.append('edge_samples_insufficient_full_aoi_histogram_used')
    if np.ptp(sample) < 0.5:
        return np.zeros_like(aoi, dtype=bool), valid, db, dict(details, failed=True, flags=flags + ['unseparated_histogram'])
    threshold = float(threshold_otsu(sample, nbins=256))
    lower, upper = sample[sample <= threshold], sample[sample > threshold]
    separation = float((len(lower) / len(sample)) * (len(upper) / len(sample)) *
                       (lower.mean() - upper.mean()) ** 2 / max(float(sample.var()), 1e-9))
    failed = separation < 0.65 or not -30 < threshold < -8
    if failed:
        flags.append('weak_or_implausible_histogram_separation')
    mask = remove_small_objects((filtered_db <= threshold) & eligible, max_size=8)
    components, _ = label(mask)
    sizes = np.bincount(components.ravel())
    sizes[0] = 0
    candidate_count = int(mask.sum())
    if len(sizes) > 1:
        mask = components == sizes.argmax()
    retained_count = int(mask.sum())
    return mask, valid, db, dict(details, thresholdDb=threshold,
                                histogramSeparation=separation,
                                spatialFilter='largest 4-connected candidate component within source-derived reservoir AOI',
                                candidatePixelCountBeforeSpatialFilter=candidate_count,
                                retainedPixelCount=retained_count,
                                omittedDisconnectedCandidatePixels=candidate_count - retained_count,
                                spatialFilterLimitation='Disconnected real water pools can be omitted; this estimates the dominant connected open-water body only.',
                                samplePixelCount=int(sample.size), failed=failed, flags=flags)
