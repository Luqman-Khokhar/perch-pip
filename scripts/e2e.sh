#!/bin/sh
# Needs xvfb, xdotool and ffmpeg. The tests open windows and press real keys, so they get a virtual screen of their own.
exec xvfb-run -a -s "-screen 0 1280x900x24" npx playwright test "$@"
