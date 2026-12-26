#What Problem Does Docker Solve? ("It works on my machine")..imagine your build a web app on windows machine using Node 24, then push it to Render (which runs Linux) or hand it to teamate on a mac. Without Docker:
#windows file paths (\) differ from linux (/)
#Installing PostgreSQL and Redis manually on Windows takes extra setup and leaves background services running on your PC

#Docker  solves this by packaging your app together with its exact Linux OS environment, Node.js version, and dependencies into one sealed, portable box wherever Docker runs (Windows, Mac, Linux, Render, AWS) that box behaves 100% identically.

#2 Docker vs a Virtual Machine (Why Docker is Fast)..VM simulates an entire physial computer, including a full heavy os (takes GBs of RAM and minutes to boot)...Docker Container: Shares your pc's underlying OS kernel and only packages the lightweight user-sapce files your app needs (starts 1 second and uses MBs of RAM)

#3 THE 4 CORE conepts of Docker (Your Master Vocabulary)
#1: Dockerfile (The Recipe/Source Code):...A plain-text file (C:\dev\server\Dockerfile) containing step-by-step build instructions (FTOM, WORKDIR, RUN, CMD)...JUst like .github/workflows/test.yml gave step-by-step instructions to GitHub's bot, Dockerfile gives step-by-step instructions to Docker's builder

#2 Image (The frozen Snapshot/Class);..when you run docker build, Docker reads your Dockerfile and produces a read-only imaage..Think of an image like a class in tsc it is sealed and template containing Linux + Node 24 + your node_modules + your compiled dist/ code, sitting on disk waiting to be started

#3 Container (The Running App/Object Instance):..When you run docker run, Docker takes the image brings it to life as a rummimg Contaimer (node dist/server.js listening on port 4000)..Think of container like a new server() you can start it, stop it, delete it or run 3 copies of the same Image side-by-side without them interfering with each other

#4 Docker Hub (Like GitHub, But for Images):..A public cloud registry where official teeams publish pre-built Images (node:24-alpine, postgress:16-alpine, redis:7-alpine) so you never have to install Node , Postgres , or Redis from scratch


#4 How Layers $ Caching make Docker Fast..every instruction in a Dockerfile creates a read-only layer stacked on top of the previous one
#Layer 1: Base Linux + Nose 24 (From node:24-alpine)
#Layer 2: Set folder (WORKDIR /app)
#Layer 3: Copy package.json & package-lock.json (COPY package*.json./)
#Layer 4 Install packages (RUN npm ci)
#Layer 5: Copy your src/ code (COPY...)

#Why order matters just like cache: npm in Github Action, if you edit src/fileroutes.ts without changing package-lock.json, Docker reuses cached Layers 1-4 in 01 seconds and only 
#rebuilds layer 5
#FROM node:24-alpine...gives the container a fresh Alpine Linux system with Node.js 24 and npm already installed inside it..a tiny Alpine Linux filesystem with Node.js..you window stays untouched while inside the image Node runs on Linux using Linux / paths and basic tools...the same family that runs on render and  and Github actions "ubuntu-lates"
#node:24-alpine is Alpine Linux Node.js 24 and npm pre-installed inside it
#node: Official Node.js image(includes node and npm).
#24: Node.js version 24.
#alpine: Alpine Linux, the lightweight Linux underneath Node
#Docker downloads (node: 24-alpine) auto from Doker Hub (https://docker.com)
#first Doker build: Docker checks your mahine first. Since node:24-alpine isnt there yet, it downloads it from docker Hub's official libray/node repository and saves in your local Docker cache..next build Docker reuses the saved copy
#WORKDIR /app creatses a folder called /app inside Linux container and sets it as the current folder for every insruction that follows..Even though /app does not exist inside node:24-alpine WORKDIR /app creates it for you auto..Same job as working-directory in GithHub Actions justing like working-directory: server in test.yml stopped you from repeating cd server on every step , WORKDIR /app makes every following COPY, RUN , and CMD operate inside /app..why /app instead of /: putting your projrct in its own folder keeps your files separated from linux system folders like /bin, /etc, and /usr...node:24-alpine comes with Linux OS folders, not a project starter folders like src/ or public
#copy*.json ./ copies package.json and package-lock.json from c:\dev\server\ on your laptop into /app/ inside the container..COPY(...) first argument(packge*.json): The source files on your Windows Pc inside C:\dev\server the * wildcard matches anything between package and json, grabbing both package.json and package-lockjson in one line..second arg (./): destination folder inside the container. Because WORKDIR /app is already set, ./ means /app/ ....resulting to app/pakage.json and app/package-lock.json
#npm ci reads app/package-lock.json and installs the exact locked versions into /app/node_modules, preventing version drift between your laptop and the container...RUN executes during docker build:..RUN executes right inside the build step and bakes the resulting /app/node_modules folder into that image layer...your laptop's node_modules never enters the container at all-Docker builds a fresh, Linux-matched /app/node_modules folder right inside /app....the node_modules never enter the container because of .dockerignore
#COPY..copies the rest of your c:\dev\server folder (src/, tsconfig.json, etc) into /app/ nside container..COPY . .: the first . is your c:\dev\server folder on Windows; the second . is /app inside the container, because of .dockerignore, Docker skips node_modules , .env, and dist auto
#RUN npm run buld: Runs at build time (when you run docker build) and bakes the compiled Js inside /app/dist into image
#CMD ["npm", "start"]: Runs at start time (when you run docker run), not during the build..each Dockerfile uses one final CMD to tell the container what process keeps it alive-here, your package.json "start" script...CMD stands for "command"
# After finishing writing the file..the next is to build the Image with docker build (docker build -t my-app-name)..inside c:\dev\server, the Docker CLI talks to Docker Desktop's engine, looks for the file named Dockerfile inside .(your current folder) and builds your image (Alpine Linux + Node:24 + /app/node_modules + compiled /app/dist). VS Code is just hosting the terminal window..The name is your choice(lowercase): -t (tag) lets you pick any name you want (claudvault-server, my-api, etc) it is not reserved keyword. Keep it lowercase (with hyphens - instead of spaces) and include the trailing space + dot(.) at the end build -t my-app-name ..
#How to lunch a live container from the image claudvault-server image
#docker run -d --name claudvault-api --env-file .env -p 4000:4000 claudvault-server
#docker run: Tells Docker to create and start a new container
#-d: Runs it in detached (background) mode so your terminal promt comes right back
#--name claudvault-ap: Names this running container cloudvault-api
#--env-file .env: Reads your runtimr variables from c:\dev\server\.env into the container
#-p 4000:4000: Forwards port 4000 on your Windows PC(left) to port 4000 inside the container (right)
#claudvault-server: Always goes last - the image name launch (which triggers CMD["npm","start"])

#docker ps: Lists currently running containers and their mapped ports
#docker logs -f claudvault-api: Streams live output from server (ctrl + c exits only the log view)
#docker stop cloudvault-api: stops the running container cleanly
#docker ps -a (docker ps without -a only shows running containers)
#docker start claudvault-api (no need to retype --env-file or -p because they were saved when docker run first created it)
#docker rm claudvault-api...Delets the stopped container completely (leaves your cloudvaut-server image untouched on disk)
FROM node:24-alpine

WORKDIR /app

COPY package*.json ./

RUN npm ci

COPY . .

RUN npm run build

CMD ["npm", "start"]