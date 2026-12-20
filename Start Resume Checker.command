#!/bin/bash
# Double-click to open the resume checker (needs Node.js). Close this window to stop it.
cd "$(dirname "$0")" || exit 1
( sleep 1; open "http://127.0.0.1:4545" ) &
exec node serve.js
