# The malware scanner service: ClamAV, its signatures, and a small HTTP server. See README.md.

# The full image already holds signatures at most some days old, so only the newest are downloaded.
# When that download fails the older ones are used; the service refuses to scan once they are too old.
FROM clamav/clamav:1.5.5-debian13-slim AS signatures
RUN mkdir /opt/signatures \
  && cp /var/lib/clamav/*.c?d /opt/signatures/ \
  && chown -R clamav:clamav /opt/signatures \
  && (freshclam --datadir=/opt/signatures --stdout || echo 'Using the signatures of the base image')

FROM node:24-trixie-slim AS node

FROM clamav/clamav:1.5.5_base-debian13-slim
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=signatures --chown=clamav:clamav /opt/signatures /opt/signatures
WORKDIR /app
COPY package.json clamd.conf ./
COPY src ./src
# Holds the socket between the server and ClamAV; only their user can reach it.
RUN install -d -o clamav -g clamav -m 700 /run/scanner
USER clamav
ENV PORT=8080
EXPOSE 8080
ENTRYPOINT ["node", "src/main.ts"]
