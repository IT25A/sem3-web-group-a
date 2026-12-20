# Preparing the server
Clone the repository using the **`--recurse-submodules`** flag. \
With node installed on your system run 
```
   npm ci
   npm run build
``` 
from inside  **`/frontend`** . 

# Running the server
After that the server can simply be started by running 
```bash
docker compose up --build
```
from inside the project folder.
The first build may fail because the inital setup of the mysql database takes longer then the server waits for it to become healthy so make sure to run again if it should fail.

# Project Links
The website is accessable at **`localhost:8080`**. \
The project includes a simple mailpit at **`localhost:8025`**.

**`Funktionen.md`** contains an AI analysis of the code base.
