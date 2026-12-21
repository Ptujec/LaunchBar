#!/bin/bash

sleep 0.02
front_app=$(lsappinfo front)
macos_major=$(sw_vers -productVersion | cut -d. -f1)
if [ "$macos_major" -ge 27 ]; then
    lsappinfo info -only bundleid "$front_app" | grep 'bundleID=' | cut -d'"' -f2
else
    lsappinfo info -only bundleid "$front_app" | cut -d'"' -f4
fi