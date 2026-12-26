cd C:\dev\server: Moves your terminal into a different folder such as C:\dev\server

docker ps -a..Docker process status (all): lists every container on the machine (running, stopped, and exited)

docker compose up -d postgres redis -Docker Compose up (detached): Starts the postgres and redis services in the background, reusing their existing container and volumes

docker compose restart redis: stops and restarts only the redis service
