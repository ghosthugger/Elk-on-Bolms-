"""SWEREF 99 TM (EPSG:3006) <-> WGS84, Lantmäteriet's Gauss–Krüger formulas (no pyproj needed)."""
import math

A_AX = 6378137.0
F = 1 / 298.257222101
LON0 = math.radians(15.0)
K0 = 0.9996
FN, FE = 0.0, 500000.0

E2 = F * (2 - F)
N = F / (2 - F)
AR = A_AX / (1 + N) * (1 + N ** 2 / 4 + N ** 4 / 64)
_A = E2
_B = (5 * E2 ** 2 - E2 ** 3) / 6
_C = (104 * E2 ** 3 - 45 * E2 ** 4) / 120
_D = 1237 * E2 ** 4 / 1260
B1 = N / 2 - 2 * N ** 2 / 3 + 5 * N ** 3 / 16 + 41 * N ** 4 / 180
B2 = 13 * N ** 2 / 48 - 3 * N ** 3 / 5 + 557 * N ** 4 / 1440
B3 = 61 * N ** 3 / 240 - 103 * N ** 4 / 140
B4 = 49561 * N ** 4 / 161280
D1 = N / 2 - 2 * N ** 2 / 3 + 37 * N ** 3 / 96 - N ** 4 / 360
D2 = N ** 2 / 48 + N ** 3 / 15 - 437 * N ** 4 / 1440
D3 = 17 * N ** 3 / 480 - 37 * N ** 4 / 840
D4 = 4397 * N ** 4 / 161280
AS = E2 + E2 ** 2 + E2 ** 3 + E2 ** 4
BS = -(7 * E2 ** 2 + 17 * E2 ** 3 + 30 * E2 ** 4) / 6
CS = (224 * E2 ** 3 + 889 * E2 ** 4) / 120
DS = -(4279 * E2 ** 4) / 1260


def to3006(lat, lon):
    phi, lam = math.radians(lat), math.radians(lon)
    s = math.sin(phi)
    phis = phi - s * math.cos(phi) * (_A + _B * s ** 2 + _C * s ** 4 + _D * s ** 6)
    dl = lam - LON0
    xi = math.atan(math.tan(phis) / math.cos(dl))
    eta = math.atanh(math.cos(phis) * math.sin(dl))
    x = K0 * AR * (xi + B1 * math.sin(2 * xi) * math.cosh(2 * eta) + B2 * math.sin(4 * xi) * math.cosh(4 * eta)
                   + B3 * math.sin(6 * xi) * math.cosh(6 * eta) + B4 * math.sin(8 * xi) * math.cosh(8 * eta)) + FN
    y = K0 * AR * (eta + B1 * math.cos(2 * xi) * math.sinh(2 * eta) + B2 * math.cos(4 * xi) * math.sinh(4 * eta)
                   + B3 * math.cos(6 * xi) * math.sinh(6 * eta) + B4 * math.cos(8 * xi) * math.sinh(8 * eta)) + FE
    return y, x  # (E, N)


def to4326(e, n):
    xi = (n - FN) / (K0 * AR)
    eta = (e - FE) / (K0 * AR)
    xp = xi - D1 * math.sin(2 * xi) * math.cosh(2 * eta) - D2 * math.sin(4 * xi) * math.cosh(4 * eta) \
        - D3 * math.sin(6 * xi) * math.cosh(6 * eta) - D4 * math.sin(8 * xi) * math.cosh(8 * eta)
    ep = eta - D1 * math.cos(2 * xi) * math.sinh(2 * eta) - D2 * math.cos(4 * xi) * math.sinh(4 * eta) \
        - D3 * math.cos(6 * xi) * math.sinh(6 * eta) - D4 * math.cos(8 * xi) * math.sinh(8 * eta)
    phis = math.asin(math.sin(xp) / math.cosh(ep))
    dl = math.atan(math.sinh(ep) / math.cos(xp))
    s = math.sin(phis)
    phi = phis + s * math.cos(phis) * (AS + BS * s ** 2 + CS * s ** 4 + DS * s ** 6)
    return math.degrees(phi), math.degrees(LON0 + dl)


if __name__ == "__main__":
    e, n = to3006(56.95284, 13.71612)
    print(f"pin -> E {e:.2f} N {n:.2f} (pyproj in Actions gave E 421911.03 N 6312869.72)")
    print("round trip:", to4326(e, n))
