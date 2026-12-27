"""PRAVAH Intermittent Water Supply Simulator package."""

import os

# Prevent Matplotlib (imported by WNTR) from attempting writes outside writable dirs
os.environ.setdefault("MPLCONFIGDIR", "/tmp/pravah_mpl_cache")
