#!/bin/sh
# What the Pi's timer starts on this laptop. Named in ~/.ssh/authorized_keys.
node "$HOME/code/usage/collector/collect.mjs"; a=$?
node "$HOME/code/life/laptop/daily.mjs"; b=$?
exit $((a || b))
