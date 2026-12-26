# Everything that the tests need: browsers, Node, Python, packages. tests/run.sh builds it, and runs in it without a network.
FROM mcr.microsoft.com/playwright:v1.66.1-noble@sha256:6e51ecafc37cbc4a35e851b5610767561f89e7f0de7d2e91032b74a24f854199 AS playwright
FROM ghcr.io/astral-sh/ruff:0.17.8@sha256:49a800f3cfca89f992186078528dc5b8d331c25256b215b598dabcaa982f98fb AS ruff

FROM ubuntu:24.04@sha256:541f4bc68ba6724c7bbf055e3f8e9fd1be134f690a5521a22e7904249ed82f09
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates git libatomic1 python3 python3-dateutil tzdata \
  && rm -rf /var/lib/apt/lists/*
COPY --from=ruff /ruff /usr/local/bin/
COPY --from=playwright /usr/local/bin/node /usr/local/bin/
COPY --from=playwright /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/npm
RUN ln -s ../lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm \
  && ln -s ../lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx

# --chmod: the tests run as another user, who must read these files also when only their owner can. It counts for the folders too.
COPY --chmod=755 tests/package.json tests/package-lock.json /packages/tests/
COPY --chmod=755 web/package.json web/package-lock.json /packages/web/
RUN npm ci --prefix /packages/tests --ignore-scripts --no-fund --no-audit \
  && npm ci --prefix /packages/web --ignore-scripts --no-fund --no-audit \
  && rm -rf /root/.npm
RUN /packages/tests/node_modules/.bin/playwright install-deps chromium webkit && rm -rf /var/lib/apt/lists/*

# Only the parts that work without a window. The tests do not use Firefox.
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
RUN --mount=type=bind,from=playwright,source=/ms-playwright,target=/all \
  mkdir /ms-playwright \
  && cp -r /all/chromium_headless_shell-* /all/webkit-* /ms-playwright/ \
  && rm -r /ms-playwright/webkit-*/minibrowser-gtk

# tests/all.sh looks here for the packages when a folder has none.
ENV PACKAGES=/packages

# The website has its own packages: they are not a part of the calendar. They are last, so the steps above stay as they are.
COPY --chmod=755 website/package.json website/package-lock.json /packages/website/
RUN npm ci --prefix /packages/website --ignore-scripts --no-fund --no-audit && rm -rf /root/.npm
