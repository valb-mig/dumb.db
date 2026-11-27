#!/usr/bin/env bash
set -euo pipefail

docker rm -f dumbdb-mysql dumbdb-mysql55 dumbdb-pg >/dev/null 2>&1 || true

docker run -d --name dumbdb-mysql -p 33057:3306 --tmpfs /var/lib/mysql \
  -e MYSQL_ROOT_PASSWORD=dumb -e MYSQL_DATABASE=acme \
  mysql:5.7 --character-set-server=latin1 --collation-server=latin1_swedish_ci >/dev/null

docker run -d --name dumbdb-mysql55 -p 33055:3306 --tmpfs /var/lib/mysql \
  -e MYSQL_ROOT_PASSWORD=dumb -e MYSQL_DATABASE=acme \
  mysql:5.5 --character-set-server=latin1 --collation-server=latin1_swedish_ci >/dev/null

docker run -d --name dumbdb-pg -p 54316:5432 --tmpfs /var/lib/postgresql/data \
  -e POSTGRES_PASSWORD=dumb -e POSTGRES_DB=blog postgres:16-alpine >/dev/null

for m in dumbdb-mysql dumbdb-mysql55; do
  until docker exec $m mysqladmin ping -h127.0.0.1 -uroot -pdumb --silent >/dev/null 2>&1; do sleep 1; done
done
until docker exec dumbdb-pg pg_isready -U postgres >/dev/null 2>&1; do sleep 1; done
sleep 2

echo "export DUMB_MYSQL=127.0.0.1:33057:root:dumb"
echo "export DUMB_MYSQL55=127.0.0.1:33055:root:dumb"
echo "export DUMB_PG=127.0.0.1:54316:postgres:dumb"
