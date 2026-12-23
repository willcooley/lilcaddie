# The Clubhouse server with its page. Build it from the root of the repository,
# which compose.yaml does. The versions are those mise.toml names.

FROM node:22.23.5-trixie-slim@sha256:f0960f8dc047f358e3fb428f36ccba21732194fa5f0cac849f401e63e62fb9e6 AS page
WORKDIR /workspace
# Takes the pnpm that package.json names.
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable pnpm
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/oxlint-config packages/oxlint-config
COPY packages/typescript-config packages/typescript-config
COPY packages/shared packages/shared
COPY packages/ui packages/ui
COPY apps/clubhouse-web/package.json apps/clubhouse-web/
RUN pnpm install --frozen-lockfile --filter '@lilcaddie/clubhouse-web...'
COPY apps/clubhouse-web apps/clubhouse-web
RUN pnpm --filter '@lilcaddie/clubhouse-web...' build

FROM eclipse-temurin:25.0.5.1_2-jdk-noble@sha256:e1a6ad3d4280bd8c0e501c240b51c85534caf2322a2ae9156fc64ed263f3892f AS server
WORKDIR /workspace
COPY apps/clubhouse-api ./
RUN java -jar gradle/wrapper/gradle-wrapper.jar --no-daemon --console=plain bootJar

# Alpine, because its own wget lets compose.yaml ask whether the page is served.
FROM eclipse-temurin:25.0.5.1_2-jre-alpine-3.24@sha256:69c2a26e9894016e274c880fa542956d005b3755f84db765145185e87405bd89
WORKDIR /clubhouse
COPY --from=server /workspace/build/libs/clubhouse-api.jar ./
COPY --from=page /workspace/apps/clubhouse-web/dist page
ENV CLUBHOUSE_PAGE=/clubhouse/page
# A number, so that a host can tell it is not root without reading the image's users.
USER 10001:10001
EXPOSE 8080
# Java would take a quarter of the machine's memory. With less than 310 MiB of heap the server refuses to start.
ENTRYPOINT ["java", "-Xmx1g", "-jar", "/clubhouse/clubhouse-api.jar"]
