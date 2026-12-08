import "dotenv/config"
import express from "express";
import cors from "cors"
import fs from "fs/promises";
//streams come from node:fs 
import fss, { ReadStream } from "node:fs";
import { fileRouter , cleanupOrphanedUploads} from "./fileRoutes.js";
import cookieParser from "cookie-parser";
import { authRouter } from "./authRoutes.js";
import { requireAuth } from "./authMiddleware.js";
import { apiLimiter } from "./rateLimit.js";
import { pinoHttp} from "pino-http"
import { logger } from "./logger.js";


 
    
const app = express();

const port = 3000;
//proxy (specifically a reverse proxy) is a middleman server that sits between users on the internet and your Express backend-receiving every incoming req first and forwarding it to your Node.js app
//ie visitors arrive at (https://onrender.com) that front desk is the reverse proxy (run by render , rilway, cloudFlre etc)..the receptionist handles HTTPS encryption checks traffic and walks the req back to node.js server
//why trust proxy Matters Because of this middleman
//1: becaue the receptionist (the proxy) is the one physically handling the request to your node server, Node sees the proxy internal badge(10.0.05) instead of the visitor's real streat adrress (102.x.x.x)
//2: fortunately the proxy writes the visitors real IP on a sticky note called x-Forearded-For
//app.set("trust-proxy, 1") because we have two ip's the proxy and user so calling trust 1, we trust one and never inspects it this leads to the second ip the real user's being inspected on each call
//trust 1 you trust the 1 proxy directly connected to express so express accepts the ip rende..etc 
app.set("trust proxy", 1);
app.use(pinoHttp({ logger}))
app.use(cors({
    origin : process.env.CORS_ORIGIN || "http://localhost:5173",
    credentials: true,
}))

app.use(express.json({limit: "100kb"}));
app.use(cookieParser())
app.use("/api/auth", authRouter)
app.use("/api/files",apiLimiter, requireAuth, fileRouter)



//app.use(express.json())
//app.use(cors()) without options applies default settings, which allow all standard (GET, HEAD, PUT, PATCH, POST, DELETE) and all origins (*)
//1 ALLOWED ORIGINS (origin: "*")
//2 ALLOWED MEHODS (GET, POST, PUTH, PATCH, POST , DELETE)
//3 ALLOWED HEADERS (automatically mirrors whatever headers the browser requests)
//4 CREDENTIALS(credentials: false): Blocks cookies and HTTP authentication headers from being sent across origins
//when origin is set to (origin: "*") credentials are false

//I Simple req no preflight
//a skips options preflight check if it meets
//1 Allowed methods GET, HEAD, POST
//2 basic content-type: text/plain, multipart/form-date, or application/x-ww-form-urlencoded
//3 SAFE HEADERS like accept or accept language

//2 PREFLIGHT REQUEST( TRIGGERS OPTIONS)
//the browser auto sendsoptions request b4 the real req
//1 SENDING JSON: Content-Type: application/json in POST
//2CUSTOM HEADERS..Authorization: Bearer<token> or X-Custom-Header
//WRITE/DELETE: PUT, PATCH, DELETE

//HOW IT WORKS
//1 b4 sending delete or json post payload, the browser sends empty options req asking: can localhost:3000 send a delete req with authorization headers?
//2(APPROVAL) your app.use(cors()) middleware intercepts that options req replies with 204 NO Content and Acces-control-allow * headers then the browser fires the req
//caching speed (maxage) you can pass maxAge: 86400 into cors() to tell the browsers to remember that preflight for 24hrs

//PREFLIGHTS OPTION PAYLOADS
//1 Access-Control-Request-Allow-Origin: browser tells the server where the req is from..
//B SERVER ECHOES BACK..Acess-Control-Allow-Origin: http://localhost...

//2 BROWSER SENDS Access-Control-Request-Method
//B SERVER REPLIES Access-Control-Allow-Methods: (GET, POST,...)

//3 BROWSER SENDS Access-Control-Request-Headers
//B SERVER REPLIES Access-Control-Allow-Headers: (...)



//FS
//1 CORE CRUD FILE OPERATIONS

//if the file already exists, writefile will completetly overwrite it without asking

//await fs.writeFile("notes.txt", "I love codding", "utf-8");

//await fs.unlink("notes.txt")

//const file =  await fs.readFile("notes.txt", "utf-8");


 //appendFile return undefined when done 
 //await fs.appendFile("notes.txt", "User logged in at 10:05 am\n");
 //const result = await fs.readFile("notes.txt", "utf-8");

//THE 3 WAYS FS HANDLES FILES
//1 synchronous (fs.readfileSync) blocks the entire node.js programm until the file is read..good for quick scripts terrible for servers
//2 callback-based(fs.readfile): runs in the bgnd and triggers a function when done
//3 promise based (fs/promises) uses async/await without callback nesting

//4 DELETING AND CHECKING INFO (info & stat);
//node.jss ueses unix-style for deleting files(unlink) b4 deleteing or reading ahuge file (stat) lets you inspect its metadata like exact size in bytes


const info = await fs.stat("notes.txt");
//console.log(`File size: ${info.size} bytes`);
//console.log(`Is it a file? ${info.isFile()}`);



//const secret = Buffer.from('Admin123', 'utf8');

//secret.toString('utf8');

//secret.toString('base64');

//const decoded = Buffer.from('QWRtaW4xMjM=', 'base64');
//decoded.toString('utf8');


//fs writefile accepts a buffer just as a string when you pass buffer node writes the exact raw bytes to the drive/ram

  //  const buffer = Buffer.from("jello");
   // const swapValue =Buffer.from("H");
    //buffer is an object instance
  //  buffer[0] = swapValue[0]!

  //  await fs.writeFile('swap', buffer);
  //  const file1 = await fs.readFile("swap", "utf-8");

    


//READABLE AND WRITEABLE STREAMS (fs.createReadStream);
//NB: fs.readfile loads the entire file into RAM at once if you try to read a huge file with readfile() node.js crashes
//streams solve this by breaking the file into buffer chunks (by default, 64KB per chunk) and feading them to your code one piece at time



//async function readBiFile() {
//try{
//const readStream = fss.createReadStream("large-file.txt", {
    //highwaterMark sets the buffer threshold every stream has an internal buffer (a temporay waiting room in memory) by default 16 objects or 16KB for normal streams
    //.write() returns false when full...when a writable stream receives data faster than it can process or flush it to disk/network its internal buffer fills up once the buffer size reaches or exceeds highwaterMark
    //writable.write(chunk) returns false

    //the readable stream pauses...seeing that false return value tells the readable stream stop reading from the source for a momemnt my buffer is full

    //drain signals its safe to resume..once the writable stream finishes flushing its internal buffer down below the highwatermark, it emits the 'drain'

    //WHY pipeline() is PREFERED IN MODERN NODE.js
    //when u use stream.pipeline() node auto wires up that entire highwatermark -> write() ===false-> pause 'drain'->resume()
 //   highWaterMark: 1024, //1chunk size in bytes(dfl 65536=64KB)
   // start: 0,//2 Byte index to start reading (inclusive);
    //end: 10, //3 Byte index to stop reading at (inclusive);
    //encoding: "utf-8", //4 Optional: decodes buffers to strings automatically

//})
//}catch(error) {
  //  console.log(error)
//}
//}
    

//1 highWaterMark (controlling Chunk Size)
//sets maximum number of bytes node reads into memory per chunck b4 firing your "data" event dflt 65536 64KB

//WHEN TO TWEAK IT:  Lower it like(16 or 1024) when learning or inspecting small files; increase it like (256 * 1024 for 256Kb) when streaming huge videos for better throughput

//start and end (reading a byte slice)
//it Reads only a specific range of bytes instead of entire file..both start and end ar zero-indexed and inclusive so{start:0, end:4} reads 5 bytes index 0,1,2,3,4 this is how video players skip forword to middle of a movie withouth downloading the whole file from start

//ENCODING (BUFERS VS STRINGS)
//Omitted(default): every chunk in readstream.on("data", (chunk) => ...) is a raw buffer
//set to "utf8": node auto decodes into string for yu and safety holds onto incomplete multi-byte character like (4-byte emoji split acroos two chunks) untll the rest of its bytes arrive in the next chunk


{/** 

async function readBiStream() {

fss.createWriteStream("large-text-file")

const readstream = fss.createReadStream("large-file.text", {
    highWaterMark: 8,
});
  
readstream.on("data", (chunk) =>{
    console.log("my chunk",chunk.toString())
});

readstream.on("end", () => {
    console.log("Finished reading")
})

readstream.on("error", (err) => {
    console.log("Failed to read:" ,err.message)
})
}
*/}

//readBiStream()
//when you pass a file name node does run a clean auto loop
//1 Opens the file: Node asks os to open the file without loading any content yet
//2 fills a small buffer bucket (chunk): it reads up to (higWaterMark) bytes (64 KB by dflt) into a single buffer in RAM
//3 hands you the chunk: Node fires "data" event with that buffer chunk so yur code can process it
//4 clears and repeats: Once "data" callback finishes that memory is free and nodes reade the next 64KB chunk repeating until the file is done and end "end" fires

//FLOWING MODE VVS PAUSED MODE;
//every createstream starts in (Paused Mode) it sits still on the disk and does not read anything yet..yu switch on in one of two ways
//a Flowing Mode(push): the moment yu attach .on("data",..) node turns on the tap and pushes chunks at yu as fast as it can read them from disk
//b Paused Mode(Pull) if yu want total control over when the next chunk is read, listen to the "readable" event instead and call readStream.read() manually.

//PAUSED MODE ("readable" Event (Pull/Paused Mode))

async function readStreamPauseable() {
const readstream =  fss.createReadStream("text.tx")
readstream.on("readable", () => {
    //if there is chunk to read call read
    const chunk = readstream.read();
    if(chunk !==null) {
        console.log("I pulled this myself", chunk)
    }

    //paused (pull mode)
    readstream.on("readable", () => {
    let chunk;
     while ((chunk = readstream.read()) !== null) {
        console.log(chunk.toString())
    }
})

})
}
//use "data" 95% of the time
//use "readble" only when you want to control how many exact bytes you pull at a time (ie readStream.read(4)) pulls strictly 4 bits at a time even if highwatermark is larger
//NB Never attach both "data" and "readable" on the same stream pick one

//"readable" (pull) tells u "data is sitting in the internal buffer ready to be read" and u reach in and pull it using .read()
//"data" (push) fires after node has already pulled the chunk out of its internal buffer and pushed it directly into ur callback argument

{/** 
const stream = fss.createReadStream("swap");

stream.on("readable", () => {
  // Pull strictly 2 bytes from the waiting room
  const firstTwoBytes = stream.read(2);
  if (firstTwoBytes) {
    console.log("Grabbed exactly 2 bytes:", firstTwoBytes);
  }
});
*/}

// paused mode (pull)

//controlling the tap .pause() and .resume()
//even in flowing Mode(.on("data")) yu can temporarily to stop the file from reading  if your code needs time to process a chunk- for example saving a chunk to a database before reading another

{/** 

const streamsz = fss.createReadStream("large-file.text", {
    highWaterMark: 5
})

if(streamsz) {
streamsz.on("data", (chunk) => {
    console.log(chunk.toString());

    //pause for a 1 sec

    streamsz.pause();

    setTimeout(() => {
        console.log("resuming stream")
        streamsz.resume()
    }, 1000)
})
}
*/}

//slicing specific bytes
// Suppose "secret.txt" contains: "HEADER:Hello World"
// "HEADER:" is 7 bytes (indices 0 through 6). "Hello" is indices 7 through 11.

{/** 

const sliceStream = fss.createReadStream("secret.txt", {
  start: 7,
  end: 11,
});

sliceStream.on("data", (chunk) => {
  console.log(chunk.toString()); // Prints ONLY: Hello
});
*/}

//Early Exit with .destroy();
//if you are searching a 10GB log file for the word "Error" and find it yu can stop wher you found it

{/** 
const longStream = fss.createReadStream("huge-server.log", {
    encoding: "utf-8"
})

longStream.on("data", (chunk) => {
    if(chunk.includes("ERROR")) {
        longStream.destroy()
    }
});
*/}



//write stream transform and zlib
//THE FOUR FUNDAMENTALL STREAM TYPES
//1 READABLE: SRC APP->APP ..fs.createReadStream(), hhttp.IncommingMessage, process.stdin...use: reading files incoming http req or db cursors

//2 WRITABLE: SRC APP->DESTINATION ..ie fs.createWriteStream(),http.ServerResponse, process.stdout..use saving files, sending HTTP res or logging output

//DUPLEX: BIDIRECTIONAL(INDEPENDENT)..Ie net.socket(TCP sockets) Websockets..use: simultaneous reading and writing where input and output are independent

//TRANSFORM: Iput->Modify->output..ie zlib.createaGzip(), crypto.createCipheriv()...use modyfying data on the fly compression encryption parsing

//1 READABLE STREAMS..an abstraction for a source of data u read from piece by piece..instead of reading the whole file into RAM 

{/** 
const paragraph = `Node.js streams alloww developers to process massive amounts of data effeciently without exhausting system memory. `


await fs.writeFile("story.txts", paragraph, "utf-8");

const textStream = fss.createReadStream("story.txts",{
    
    encoding: "utf8",
    highWaterMark: 10,
    //delivers 18bytes in 6-byte chunks
});
//conrolling the flow(pasue) n (resume)
textStream.on("data", (chunk) => {
    if(chunk.includes("developer")) {
        console.log("Found data! Destroying stream early...");
        textStream.destroy();
    }
    console.log('Received',chunk)
});  


const manipulateStream = fss.createReadStream("story.txts", {
    encoding: "utf-8",
    highWaterMark: 15
})
    

let chunkCount = 0;
manipulateStream.on("data", (chunk) => {
    chunkCount++
    console.log(`[Chunk ${chunkCount}]: "${chunk}`)
})
//pause after every chunk 
manipulateStream.pause();
 
setTimeout(() => {
    console.log("Resumin...\n")
    manipulateStream.resume()
}, 800);

manipulateStream.on("end", () => {
    console.log("done")
})





*/}
//nb "end" vs "close"
//1 end fires only when all data has been completely read.
//2 close fires whenever the stream and its underlying resources like a file handle or network socket have been closed whether its finished normally or was stopped early with the destroy();
//PASSING an ERROR to destroy(err)
//if yu call textstream.destroy(new Error("Custom abort")) node will emit the "error" event with that error right before emiting "close"

//WRITABLE STREAMS
//1 fss.createWriteStream() writting to disk
//2 res in HTTP/Exprss sending a res
//3 process.stdout (printing to terminal)

{/** 

const writestream = fss.createWriteStream("output.txt", {
    encoding: "utf-8"
})
writestream.write("First line of data.\n")
writestream.write("Second line of data.\n");
writestream.end("done")//signal that no more data will be written
//listen for "finish" event
writestream.on("finish", () => {
    console.log("All data has been written and flushed")
})
writestream.on("error", (error) => {
    console.log(error.message)
})
*/}


//BACK PRESSURE ("drain")
//what happens if yu call writestream.write() 100,000times in a tight loop? writing to a hdd is much slower than javascript executing a for loop in memory
// if you dont slow down node.js buffers all 100,000 chunks in RAM and the server crashes an Out of Memory error
//Node.js solves this with BackPressure;
//1 Ever .write(chunk) call returns a boolean(true or false).
//2 true means: "My internal buffer still has room-keep writing"
//3 false means "my internal buffer is full (highwaterMark reached" stop writing and wait for me to emit "drain" event

{/** 
const writestream2 = fss.createWriteStream("big-output.txt",{
    highWaterMark: 16
})
let i=0;


function writeManyTimes(){
    let canContinue = true;
    while(i < 10 && canContinue) {
        i++;
        const chunck = `Line number ${i}\n`;
        canContinue = writestream2.write(chunck);
        console.log(`Wrote line ${i} | Buffer still has space? ${canContinue}`)
    }
    
    if(i < 10) {
        console.log("---Buffer full! Waiting for \"drain\" ");
       writestream2.once("drain", () => {
           console.log("---Drained! Resiming writes...");
            writeManyTimes();
        })
    } else {
        writestream2.end()
    }
}
//when the write hits the highwatermark limit write will return false else true meaning data is still pushed

writeManyTimes()
*/}
//TRANSFORM STREAM
//Every custom Transform stream has two methods you can define
//1 transform(chunk, encoding, callback) runns on every chunk that passes through
//flush(callback) (optional) runs once at the very end after all chunks have been prcessed, right b4 the stream closes



import { Transform } from "node:stream";
const myTransform = new Transform({
    transform(chunk, encoding, callback) {
        //1 inspect or modify "chunk"
        //call.push(result) to pass data forward (optional)
    },
    flush(callback) {
        //optional: push any final summary/footer dta before closing
        //call callback() when finished
    }
})

//PATTER A: 1-to-1 Modification (Mutate Every Chunk) every incoming chunk produces one outgoing chunk ie uppercasing, redacting passwords or formatting text


const redactSecrets = new Transform({
    transform(chunck, encoding, callback) {
        const cleaned = chunck.toString().replace(/secret/gi, "[REDACTED]");
        this.push(cleaned);
        callback()
    }
})

//PATTERN B: Filtering (1-to-0-Drop Unwanted Chunks)...if you simply do not call this.push() before calling callback() that chunk is silently dropped from the stream;

const skipEmptyChunks = new Transform({
    transform(chunk, encoding, callback) {
    const text = chunk.toString().trim();

    if(text.length > 0) {
        //only forward non empty data
        this.push(text + '\n')
        callback()
    } 
    callback();
    }
})

//Patter C: Using flush() to Add a summary at the End..flush runs once at the very end after all chunks have been processed right before the stream closes.

let totalChars = 0;
const countTag = new Transform ({
    transform(chunk, encoding, callback) {
        const text = chunk.toString();
        totalChars+= text.length;
        this.push(text);
        callback()
    },
    flush(callback) {
        this.push(`\n\n--TOTAL CHARACTERS:${totalChars}`)
        callback()
    }
})

import { pipeline } from "node:stream/promises";
//using the transform
await pipeline(
    fss.createReadStream("story.txts"),  
    countTag,
    fss.createWriteStream("tagged-stroy.text")
)

//Remainder Buffer pattern..
//THE PROBLEM: SPlit Boundaries
//suppose your file has three lines of text, and highwaterMark: 10 slices chunks arbitarily
//1 Chunk 1: "apple\nban"
//2 Chunk 2: "ana\ncherry"
//if you just split on "\n" inside each chunk separately "banana" gets broken into "ban" and "ana"
//THE SOLUTION: KEEP  a remainder Variable;
//yu store an incomplete trailing piece in a let remainder = "" variable between chunks glue it to the front of the next chunk and emit the very last leftover piece inside flush();


let remainder = "";
let lineNumber = 0;
const numberLinesTransform = new Transform({
    transform(chunk, encoding, callback) {
        //combine the chunks 
        const combined = remainder + chunk.toString();
        //split by new line
        const lines = combined.split("\n");
        //the last element might be an incomplete line save it for the next time
        remainder = lines.pop()?? "";
        // process all guranteed-complete lines
        for(const line of lines) {
            lineNumber++;
            this.push(`[line ${lineNumber} ${line}]\n`)
        }
        callback();
    },
    flush(callback) {
        if(remainder.length > 0) {
            lineNumber++;
            this.push(`[line ${lineNumber}] ${remainder}\n`)
        }
        callback()
    }
})

//PART 1: OBJECT MODE STREAMS
//by default node.js streams only allow bytes(buffer, uint&Array) or string chunks, and highwatermark counts bytes
//1: your stream can emit and receive any js value, obj arrays, numbers or booleans(everything except null because this.push(null) signals the end of the stream);

//2 highwatermark now counts the number of objects in the buffer(dflt 16 objects) instead of bytes

//NB TRANSFORM STREAM LETS YU ENABLE OBJECT MODE ON JUST THE OUTPUT SIDE (readableObjectMode: true) while keeping the input side as raw text (writableObjectMode: false)




{/*
function createCsvParser(){
    let remainder =""
    return new Transform({
        writableObjectMode: false, // input raw buffer
        readableObjectMode: true, //output js object

        transform(chunk, encoding, callback) {
            const lines = (remainder + chunk.toString()).split(/\r?\n/);
            remainder = lines.pop() ?? "";
     
            for(const line of lines) {
                if(!line.trim()) continue;

                const[name, city] = line.split(",");
                this.push({name: name?.trim(), city:city?.trim()})
            }
            callback()
        },
        flush(callback){
            if(remainder.trim()) {
                const [name, city] = remainder.split(",");
                this.push({name:name?.trim(), city:city?.trim()})
            }
            callback()
        }
    })
}

const parser = createCsvParser();
parser.write("Amina,Mombasa\n Brian,Nairobi\n mike,mombasa");
parser.end();

for await ( const user of parser) {
    console.log("Parsed Object", user)
}


*/}
//NDJSON (Newline-Delimited JSON) ...is the industry standard
//why regular JSON Breaks Streaming 
//regular JSON array([{...}, {...}]) you cannot parse it until the very last arrives at the end meaning you have to buffer the entire payload in memory first

//NDJSON (one json Object per line) every line is a compelte valid json object followed by \n
{/** 
{"id":1,"name":"Amina","city":"Mombasa"}\n
{"id":2,"name":"Brian","city":"Nairobi"}\n
{"id":3,"name":"Zawadi","city":"Kisumu"}\n
*/}
//the instant a new line arrives yoy can JSON.parse(line) immediately without waiting for the rest of the stream

//turn js obj into NDJSON LINES SO THEY CAN BE SENT OVER HTTP (res) or saved to a file

{/** 

function createNdjsonStringifier() {
    return new Transform({
        writableObjectMode: true,//input object
        readableObjectMode: false,//output raw text/buffer
//pick one object at a time push it plus new line..node delivers one whole js obj at  a time
        transform (obj, encoding, callback) {
            this.push(JSON.stringify(obj) + "\n");
            callback()
        }
    })  
}
*/}

//parser: NDJSON text->js Objects....reads raw NDJSON chunks even if a json object is cut right down the middle across network packets


{/*
function creacteNdjsonParser(){
    let remainder ="";
    return new Transform({
        writableObjectMode: false,//input bytes
        readableObjectMode: true,

        transform(chunck, encoding, callback) { 
            //makse sure we get full object..lines is a brand new temporary local array fresh inside transforn for each single chunk and gets thrown as soon as that chunks finishes..so we save the remainder outside/\r?\n/"); 
            const lines = (remainder + chunck.toString()).split(/\r?\n/)
            remainder = lines.pop()?? "";
            //line of line works just on single object
            for(const line of lines) {
                if(!line.trim()) continue;
                //this.push pushes the parsed object outside the transform stream into its readable output..this.push is like a return
                try {
                    this.push(JSON.parse(line));
                }catch(err){
                    return callback(new Error(`Invalid NDJSON line: ${line}`))
                }
            }
            callback()
        },
        flush(callback){
            if(remainder.trim()){
                try{
                    this.push(JSON.parse(remainder))
                } catch (err) {
                    return callback(new Error(`Invalid trailing NDJSON: ${remainder}`))
                }
            }
            callback()
        }
    });
}


*/}
//Readble...is the base class in Node.js for any data source that produces chunks whether it creates Buffer chunks or js objects depends on how yu create it

//Readable.from(iterable) auto enables object mode

{/*

import {Readable} from "node:stream"
//use this fro small scripts as it loads the whole array in ram though it outputs one object at a time
const dbCursor = Readable.from([
  { id: 1, name: "Amina", city: "Mombasa" },
  { id: 2, name: "Brian", city: "Nairobi" },
  { id: 3, name: "Zawadi", city: "Kisumu" },
]);

const stringifier = createNdjsonStringifier();
const parser1 = creacteNdjsonParser();
pipeline(dbCursor, 
    stringifier, 
    parser1,
    //source represents the readable stream...the (*) makes the function Async generator function which allows the function to pasue and yield values one by one like a stream instead of returning just once like a normal function..it pauses on every await and waits
async function* (source) {
    for await (const user of source) {
        console.log(user)
    }
}
);  

*/}

//DUPLEX STREAMS...Transform stream has 1 connected pipe what goes into .write() gets modified and comes out of .on("data")
//a DUPLEX STREAM has two completely separate independent pipes inside one object
//THE READBLE SIDE (read(size)) plus data from external source like incoming messages from a remote server
//THE WRITABLE SIDE (write(chunk, encoding, callback)) - sends data to an external destination

//REAL WORLD EXAMPLES OF DUPLEX STREAMS
//TCP sockets(net.socket) when node.js sever connects to db the socket is a duplex stream you write sql queries out one side while datbase rows flow in on the other
//WEBSOCKETS...two wy live chat or game connections 

{/*

import { Duplex } from "node:stream";
const incomingMessages = [
    "Server: Welcome to the chat!\n",
    "Server: Type anything to send.\n",
    "Server: Goodbye!\n"
];
//a duplex stream bundles one readble stream and one writablestream togrther inside a single obj so it can send and receive data at the same time
const chatSocket = new Duplex({
    write(chunk, encoding, callback) {
        const outgoing = chunk.toString().trim();
        console.log(`[OUTGOING -> Server]: "${outgoing}"`);
        callback();
    },
    read(size){
        //remove the first message from the array one at a time
        const nextMsg = incomingMessages.shift();
        if(nextMsg) {
            //push the message for next chunk
            this.push(nextMsg);
        } else {
            this.push(null)//no more incoming messages close the readable side!
        }
    }
});

chatSocket.on("data", (chunk) => {
    console.log(`[incoming channel ended.]`);
});

chatSocket.write("Hello Server");
chatSocket.write("How are you?");
//closes the writable half..this.push(null) closes the readble
chatSocket.end();
chatSocket.on("finish", () => {
    console.log("Outgoing channel finished.")
});

//duplex write side...duplex stream write and read are two completely separate independent cahnnels living in thr same object
const myDuplex = new Duplex({
    //1 runs when you call myDuplec.write
    write(chunk, encoding, callback) {
        console.log("You wrote:", chunk.toString());
        callback()
    },
    //2 readside runs automatically when you listen with .on("data")
    read(){
    //when you push your string its coverted to buffer
        this.push("Reply from the other side");
        //this.push(null) terminates the stream
        this.push(null);
    }
})
myDuplex.on("data", (chunk) => {
    console.log("You read", chunk.toString())
})  
myDuplex.write("Hello");
myDuplex.end()



*/}


{/*
app.get("/stream", async (req, res) => {
  res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");

  async function* users() {
    yield { id: 1, name: "Amina", city: "Mombasa" };
    await new Promise((r) => setTimeout(r, 800));
    yield { id: 2, name: "Brian", city: "Nairobi" };
    await new Promise((r) => setTimeout(r, 800));
    yield { id: 3, name: "Zawadi", city: "Kisumu" };
  }

  const toNdjson = new Transform({
    writableObjectMode: true,
    transform(obj, encoding, callback) {
      this.push(JSON.stringify(obj) + "\n");
      callback();
    }
  });

  await pipeline(Readable.from(users()), toNdjson, res);
});


//NB Readable.from() automatically uses Object Mode, it keeps each item in its og js format ...to main logic is to pick one item at a time like a stream
 
//ABORTING STREAMS USING ABORT CONTROLLER

app.get("/stream1", async(request, response) => {
    response.setHeader("Content-Type","application/x-ndjson; charset=utf-8");

    const controller = new AbortController();
    response.on("close", () => {
        if(!response.writableEnded) {
            console.log("Client disconnected early");
            controller.abort()
        }
    })

    async function* users() {
        for(let i=1; i<=10; i++) {
            if(controller.signal.aborted) return

            yield{id: i, name: `user ${i}`};
            await new Promise((r) => setTimeout(r, 800))
        }
    }

    const toNdjson = new Transform({
        writableObjectMode: true,
        transform(obj, encoding, callback) {
            this.push(JSON.stringify(obj) + "\n");
            callback()
        }
    });

    try {
        await pipeline(
            Readable.from(users()), toNdjson, response, {signal: controller.signal}
        )
    } catch (err: any){
        if(err.name === "AbortError"){
            console.log("Pipeline aborted cleanely-zero wasted wrok")
        }else {
            console.log("unexpected stream erro:", err)
        }
    }
})


*/}

{/** 
Buffers & Binary Data Roadmap

1. Bits, Bytes, and Hexadecimal — Understanding what a byte (0–255 / 0x00–0xFF) actually is and how raw memory stores numbers.
2. Character Encodings (utf-8, ascii, hex, base64) — How letters, symbols, and multi-byte emojis convert between text and raw bytes.
3. Creating Buffers (Buffer.from, Buffer.alloc, Buffer.allocUnsafe) — Creating buffers safely and why allocUnsafe can expose leftover memory.
4. Reading, Writing, and Modifying Bytes — Accessing individual bytes (buf[0]), writing numbers (writeUInt8, writeUInt16BE), and understanding why Buffer has a fixed size.
5. Slicing & Combining Buffers (subarray, Buffer.concat) — Extracting parts of a buffer without copying memory, and joining stream chunks together safely.
6. Real-World Binary Projects — Inspecting file "magic bytes" (verifying if an upload is genuinely a PNG/JPEG/PDF) and building a binary Transform stream.
*/}


{/*

//MANUAL BACKPRESSURE HANDLING WITH A REAL EXAMple
import { Writable } from "node:stream";
import { once } from "node:events";

//once is a built-in utility function from node:js node:events module that converts a single event emission into a promise allowing yu to use await with eventemitters and streams..because node streams inherit from eventemitter they normally communicate using .on("eventName", callback) .once(emitter, "eventNmae") lets you pasue an async function unyil that specific event fires one time instead of writing messy nested callbacks
//call end when all done

const slowWriter = new Writable({
    highWaterMark: 10,
    write(chunk: Buffer, encoding, callback) {
        console.log(`Writing: ${chunk.toString().trim()}`);
        setTimeout(callback, 500)
    }
});

async function runManualBackPressure() {
    for(let i=1; i<=5; i++) {
        const chunk = `Chunk-${i}\n`

        const canContinue = slowWriter.write(chunk);
        if(!canContinue) {
            console.log("Buffer full (highwatermark reached waiting for drain");
            //once listens for the drain event which will be emitted by slower writer to resume writing
            await once(slowWriter, "drain");
            console.log("Drained resuming...")
        }
    }
    slowWriter.end()
}
runManualBackPressure()

const mywriter = new Writable({
    //a writable stream has no physical control over what yu pass into .write() if y ignore its false warning and keep throwing data it will crash
    highWaterMark:2,
    write(chunk: Buffer, encoding, callback) {
        console.log(`writting ${chunk.toString()}\n`);
        //the callback must be called to stop the writing
        callback()
    }
});
mywriter.write("hello world")

//creating a readable
const source = Readable.from(async function* (){
    yield 'Chunk 1\n';
    yield 'Chunk 2\n'
}())

async function readStreams () {
    for await (const chunk of source) {
        console.log("Read", chunk.toString().trim())
    }
    console.log("finished")
}

readStreams()

*/}

// NODE STREAMS WB STREAMS INTEROP (Readable.toWeb()) and Readable.fromWeb()
//1 Node.js Streams (node:stream) created in 2009 specifically for node.js (Readble, Writable, TransForm) used by fs, expresss req/res and older Node libraries
//2 Web Streams (ReadableStream, WritableStream, TransformStream): The modern browser standard used by fetch() in react, Next.js App Router CloudFlare Workers  and AI SDKs
//because node.js v8+ supports both yu often need to convert between them ie when yur node backend fetches a stream from an external api using fetch which gives yu a WebReadbaleStream and wants to pipe it into fs.createWriteStream() or Express res which expects a node Readable 

//1 Readable.fromWeb(webStream) -> converts a web Readble Stream like Responsse.body from fetch into node.js readbleStream so yu can return it in a modern new Response(webStream)
//in react whenever u call fetch() to receive a stream from node response.body is a Web ReadableStream
//in node backend
//yur server routes req and res and files use Node.js Streams
//the time yu will touch readable.fromWeb() in server is if ur server call a third party api using fetch
//The MAIN DIFFERENCE BETWEEN THEM IS THE API DESIGN THE DATA TYPE (Uint*Array instead of Node Buffer) and how backpressure is pulled
//node Readble emits node specific Buffer Objects which are node only subclass of Uint8Array with extra helper methods like .toString("utf8")
//Web ReadableStream: Emits standard browsser Uint8Array objects raw bytes arrays that work everywhere chrome safari edge etc
//the browser auto wraps the incoming network bytes into a web readablestream res.body the moment the fetch receives the response

//we use fetch for streams in the front end
//NB BY DEFAULT IN THE BROWSER AXIOS WAITS UNTIL THE SERVER CLOSES THE CONNECTION RES.END BEFORE RESOLVING YUR AWAIT AXIOS.GET(...) PROMISE IF UR  BACKEND STREAMS A BROWSER AXIOS REQUEST WILL JUST HAND ON THE AWAIT FOREVER

{/** 

import { Readable } from 'node:stream';

// Web ReadableStream -> Node.js Readable
const nodeStream = Readable.fromWeb(webStream);

// Node.js Readable -> Web ReadableStream
const backToWeb = Readable.toWeb(nodeStream);
*/}

//(Note: Writable and Duplex in node:stream also have .fromWeb() and .toWeb() static methods if you ever need to convert writable or duplex streams.)

//STRING DECODER & TEXTDECODER
//streams slice data purely by byte count(ie highwatermark: 2) completely blind to what the letters or characters those bytes represnt
//in UTF-8 ENCODING
//1 NORMAL ENGLISH LETTERS (A, B, C) TAKE 1 BYTE EACH
//2 SPECIAL CHARACTERS (&, @) TAKE 2 BYTES TO 3 EACH
//3 EMOJIS(🚀,KE) TAKE 4 BYTES EACH
//IF A STREAM HAS HIGHWATERMARK:2 AND READS "HI🚀" THE BYTES LOOK LIKE..H=1BYTE(0x48) I=1BYTE(0x769) 🚀=4BYTES (0xF0, 0x9A,0x9F,0x80)
//when node slices this into two nytes chunks
//chuk1: =>"hi"
//chunk2:[0xF0, 0x9F]=>first half of🚀
//chunk3: [0x9A, 0x80] =>second half of🚀
//if u call chunk.tostring("utf-8") on chunk 2 and chunk 3 indivudually node sees half characters and outputs ``(corrupted replacement diamond) instead of🚀

//HOW STRINGDECODER FIXES IT IN NODE.JS
//Stringdecoder from Nodes built in node:string_decoder module acts like a smart holding room for UTF-8 characters 


{/*
import { StringDecoder } from "node:string_decoder";
const byteStream = Readable.from([
    Buffer.from([0x48, 0x69]),//"hi"
    Buffer.from([0xF0, 0x9f]),//first 2 bytes of🚀
    Buffer.from([0x9a, 0x80]),//last 2 bytes of🚀
])

async function decodeSafely(){
    const decoder = new StringDecoder("utf8");

    for await( const chunk of byteStream) {
        const text = decoder.write(chunk);
        console.log("Decoded piece", JSON.stringify(text))
    }
    const remaining = decoder.end();
}
//WHENEVER U ARE COVERTING INCOMING STREAM CHUNKS (BUFFER OR UINT8ARRAY INTO TEXT("STRING")) PIECE BY PIECE BEFORE THE WHOLE STREAM FINISHES YU SHOULD USE STRINGDECODER IN NODE OR TEXTDECODER STREAM:TRUE IN REACT

//Note: In Node.js, if you call readStream.setEncoding('utf8') on a Readable stream, Node actually uses StringDecoder automatically under the hood for you!)
decodeSafely()

*/}

//BUFFERS AND BINARY DATA
//1 MEMORY ALLOC & SECURITY( alloc vs allocUnsafe + Off-Heap Memory)
//2 reading and manipulating raw bytes (Hex, Base64, Big/Little, Endian, and SLicing)
//Real-world Production Ue Case (inspecting "Magic Bytes" to verify uploaded files)

//WHAT IS A BUFFER
//Normal js objects and strings live inside v8s garbage-collected heap
//A buffer is a fixed-size block of raw C++ memory allocated outside V8's haep and buffer is simply a unit8Array view pointing to those raw bytes
//why this matters: V8's garbage collector doent have to scan massive 50 MB file chunks when cleaning up memory keeping your server fast
//FIXED SIZE  (cannot resize)
//once yu create Buffer.alloc(5) it is locked at 5bytes forever u can overwrite the bytes inside those 5 slots but yu cannot .push() a 6th byte onto it unlike a js array
//BUUFER.ALLOC(10) RESERVERS TEN BYTES OF RAM AND FILLES EVERY SLOT WITH 0x00(zeros).Safe, predictacble and clean
//Buffer.allocUnSafe(10) Reservers 10 bytes of RAM without wiping what was previously stored in that memory it is faster beacuse it skips zero filling but if yu sen an un-overwriten allocUnsafe buffer over the network yu could accidentally leak leftover passwords, tokens or old request data sitting in Ram...always use Buffer.alloc() unless 100% overwriting every single byte immediately
//buffer.allocUnsafe(size) literally hands yu raw bytes from yur node.js process's ram that were previously used by something else without wiping them first
//if u need to use the allocUnsafe(size) u must overwite the whole size as in fill the whole size 

//BUFFERS INSPECTING "MAGIC BYTES" IN PRODUCTION
////ie yur react app lets users upload avatar.png a malicious user can take a harmful .exe or .sh script rename it to avatar.png and upload it if yur backend only checks file.originalName.endswith(".png") or the HTTP COntent-Type haeder it gets fooled
//THE SOLUTION "Magic Numbers"
//every real file format starts with a specific sequence of hexadecimal signature bytes at the very beginning of the file
//1 PNG image: ALWAYS STARTS WITH 89 50 4e 47 0d 0a 1a 0a
//NB (50 4e 47) IN ASCII IS LITERALLY "PNG"
//JPEG image: ALWAYS STARTS WITH ff d8 ff;
//PDF document: ALWAYS STARTS WITH 25 50 44 46 ("%PDF")
//USING STREAM AND BUFFER YOU ONLY NEED TO READ THE FIRST 8bytes to verify

function isPngFile(buffer: Buffer): boolean {
  const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  if (buffer.length < 8) return false;
  return buffer.subarray(0, 8).equals(pngMagic);
}

{/** 

const stream3= fss.createReadStream('upload.png', { start: 0, end: 7 });

stream.on('data', (chunk: Buffer) => {
  if (isPngFile(chunk)) {
    console.log('Verified: Genuine PNG image!');
  } else {
    console.log('Rejected: Fake file extension!');
  }
});
/*}
//1: EVENT LOOP & LIBUV(WORKER THREADS & CHILD PROCESSES)
//2: THE ACHITECTURE -> V8 vs Libuv
//3: THE EXACT PHASES & MICROTASKS (nextTick -> Promise->Timers->Poll->setImmediate)
//4: Real world Traps(Blockinng vs Starving The Event Loop)

//WHAT IS INSIDE NODE.JS (V8 + Libuv)
//when yu run server.js node.js is actually two major engines working together glued by C++ bindings
//1 Googles's V8 Engine(Single-Threaded)
//its only job is to read your js/typescript code compile it to machine code and executes it one line at a time on ONE main thread
//V8 knows nothing about files (fs) HTTP servers, timers (setTimeout) or Databases
//2 LIBUV (C++ Library -Event Loop+ OS + Thread Pool);
//libuv is what gives node.js its asynchronous superpowers whenever your js code calls an async operation like fs.readfile, fetch, setTimeout or db query), V8 hands that task to Libuv and immediately moves on to the next line of js

//LIBUV SPLITS BACKGROUND WORK INTO TWO DIFFERENT MECHANISMS
//A OS Kernel Async I/O (Network, HTTP, Sockets, Database)
//for anything over the network(http, net, postger, redis, fetch), libuv does not use threads at all istead Libuv hands the network socket directly to your os kernel(IOCP on windows, epoll on linux, kqueue on MacOs) the os watches thousands of sockets at the same time and taps Libuv on the shoulder the moment data arrives
//B Libuv's C++ Thread Pool (4 Threads by Default)
//some tasks dont have true no-blocking OS kernel suppoet-specifically:
//1 File system (fs.writable, fs.readablestream)
//2 DNS lookups(dns.lookup)
//3 Heavy built-in crypto(crypo.pbkdf2, crypto.scrypt, crypto.randombytes)
//3 Compression (zlib.gzip, zlib.deflate)

//for these  4 categories libuv maintains a pool of 4 worker threads in C++ (which you can increase up to 1024 using process.env.UV_THREADPOOL_SIZE ="8")

//BACKGROUND JOB QUEUES(BullMQ + Redis)
//WHY WE NEED THEM IN PRODUCTION
//imagine  a user clicks "checkout" or "upload Video" and your backend needs to
//1 save the order to db(10ms)
//2 Generate a PDF receipt (1,500ms)
//3 Send a confirmation email via Resend/SendGrid(800ms)
//4 Notify a webhook(500ms)
//without a job Queue(Bad) ur expres routr awaits's all 4 steps before calling res.json() the user stares at a spinner 3+ seconds and if the email provider is temporarily down the whole checkout req crashes
//with a job Queue(pro standard) your express route saves the order to pdsql, drops a tiny JSON message({orderId: 99, email: "mike@example.com"}) into redis in 2ms, and immediately responds 202 Accepted to React A separate Worker process picks up the job in the background and handles the PDF+ email safely
//THE JOB QUEQUE IS STORED IN REDIS DB
//YOU IMPORT THE Queue and worker from 'bullmq'
//first you install the package
//QUEUE: USED BY YOUR EXPRES ROUTE TO PUUSH NEW JOBS INTO REDIS
// WORKER: USED BY YOUR BACKGROUND PROCESSOR TO PULL AND EXECUTE JOBS FROMREDIS
//BullMQ is a FIFO linked list stored inside Redis (using Redis Lists & Sorted Sets) where jobs enter at the tail (queue.add) and workers pull from the head

{/**
    import {Queue} from "bullmq"
    //step 1 define where redis lives
    const connection = {
    host: "127.0.01=.1",
    port: 6379,
    };

    // create the queue instance
    //connection the name of the queue
    const receiptQueue = new Queue("receipts", {connection})

    //adding a job to receipts
    //the add takes 3 args 1:actionName 2:dataObject, optionsObject}
    await receiptQueue.add(
    'send-pdf',
    {orderId: 50, email: "mikemunga@example.com"},
    {attempts: 3,
    removedOncomplete: true
    }
    )
    */}


    //THE WORKER TO RUN THE JOB..the worker lives in node
    {/**
        import { worker } from "bullmq"
        const connection = {
        host: "127.0.0.1",
        port: 6379
        }

        const receiptWorker = new Worker(
        "receipts",
        async (job) => {
        console.log(`Running ${job.name} for order #${job.data.orderId});

        await sendReceiptEmail(job.data.email, job.data.oredrId)
        },
        {connection}
        )


        import express from 'express';
import { Queue } from 'bullmq';

const app = express();
app.use(express.json());

const connection = { host: '127.0.0.1', port: 6379 };
const receiptQueue = new Queue('receipts', { connection });

app.post('/api/checkout', async (req, res) => {
  const { orderId, email } = req.body;

  // 1. Save order to PostgreSQL first (e.g., await db.orders.create(...))

  // 2. Drop the background job into Redis (~2ms)
  const job = await receiptQueue.add(
    'send-pdf',
    { orderId, email },
    { attempts: 3, removeOnComplete: true }
  );

  // 3. Respond immediately to React without waiting for the PDF or email!
  res.status(202).json({
    message: 'Order placed! Your receipt will arrive shortly.',
    jobId: job.id,
  });
});

//this logic is for notification to tell the user ie paid order palaced as they wait the email provider or sms etc
//if you need live data you can link it to another route and send the user a url to look at the details

        */}


//WEB HOOKS & IDEMPOTENCY(HANDLING M-PESA DARAJA/ STRPE callbacks without duplicate processing)


{/*

import path from "node:path";
  
//source generator yielding 1 order every 300ms constant tiny RAM
async function* generateOrders(){
    const cities = ["Mombasa", "Nairobi", "Kisumu", "Nakuru"];
    
    for (let i=1; i<=15; i++) {
        yield {
            orderId:`ORD-${i}`,
            customer: `Customer_${i}`,
            city: cities[i % cities.length],
            amountKes: i * 500,
        }
        await new Promise((resolve) => setTimeout(resolve, 80))
    }  
}


function createNdjsonsSTrings() {
    return new Transform({
        writableObjectMode: true,
        readableObjectMode: false,
        transform(obj,_, callback) {
            this.push(JSON.stringify(obj) + "\n");
            callback()
        },
        flush(callback) {
            this.push( "\n" )
            callback()
        }
    })
}

app.get("/api/orders/stream", async(_, response) => {
    response.setHeader("Content-Type", "application/x-ndjson; charset-utf-8");
    response.setHeader("Cache-Control", "no-cache");

    try {
        await pipeline(
            Readable.from(generateOrders()),
            createNdjsonsSTrings(),
            response
        )
    } catch (err: any) {
        if(err.code === "ERR_STREAM_PREMATURE_CLOSE") {
            console.log("Client stopped stream early")
        }
    }
})



async function* generateStory() {
    const story =
       "At dawn along the quiet shores of Kuruwitu, the Indian Ocean pulled back to reveal hidden coral tide pools. " +
    "A lone fisherman checked his wooden outrigger, watching silver waves catch the first gold light of morning. " +
    "Somewhere out beyond the reef, a new journey was just beginning.";

    const tokens = story.split(/(?<=\s)/);

    for (const token of tokens) {
        yield token;

        const delay = Math.floor(Math.random() * 1000) + 40
        await new Promise((resolve) => setTimeout(resolve, delay))
    }
}


app.get("/api/story/stream", async(request, response) => {
    response.setHeader("Content-Type", "text/plain; charset=utf-8");
    response.setHeader("Cache-Control", "no-cache");

    try {
        await pipeline(Readable.from(generateStory()), response)
    } catch (err: any) {
        if(err.code === "ERR_STREAM_PREMATURE_CLOSE") {
            console.log("Story stream error:", err)
        }
    }
})


async function* myLines (){
const message = `hello
how are  you today?
can we meet tommorow?
if you will will be available let me know`;

const pieces = message.split("\n");

for  (const piece of pieces) {
    yield piece + "\n";
  await new Promise((resolve) => setTimeout(resolve, 3000))
}

}




app.get("/api/streamer", async(request, response) => {
    //tells browser we are sending text in utf8
    response.setHeader("Content-Type", "text/plain; charset=utf-8");
    //tells reverse proxies not to cache but connect it to browser directly
    response.setHeader("Cache-Control", "no-cache");
    //stops the browser from buffering the first 1KB of data to guess file type
    response.setHeader("X-Content-Type-Options", "nonsniff")

    try{
        await pipeline(Readable.from(myLines()), response)
    } catch (err) {
        console.log(err)
    }
})

async function* streamEvents(message:string) {
    if(message.length <=1) return
    const pieces = message.split("\n");

    for (let i=0; i<pieces.length; i++) {
        const payload = {
            step: i + 1,
            total: pieces.length,
            text: pieces[i],
            timeStamp: Date.now()
        };

        yield JSON.stringify(payload) + "\n";

        await new Promise(resolve => setTimeout(resolve, 2000))
    }

}



app.post("/api/stream-json", async (request, response) => {
    const { message } = request.body || {};
    response.setHeader("Content-Type", "application/x-ndjson; charset=utf-8")
    response.setHeader("Cache-Control", "no-cache");
    response.setHeader("X-Content-Type-Options", "nosniff");

    try {
      await pipeline(Readable.from(streamEvents(message)), response)
    } catch (error) {
        console.log("Stream error")
    }
})


app.use("/api/upload", multipartRouter )

export function createMagicByteValidator(){
    //create  a safe empty buffer starting point length:0
    let headerBuffer = Buffer.alloc(0);
    let isValidated = false;

    return new Transform({
        transform(chunk, encoding, callback) {
                if(isValidated) {
                    //this does this.push and callback() at once..the null means no error following node.js starndard error-first callback
                    return callback(null, chunk)
                }
                //the headerBuffer gives us a base holder to cancat the incoming bytes as network packets arrive in upredictable sizes sometimes 3bytes sometimes 1,400 so we cannoot inspect 8byte dirrectly
                headerBuffer = Buffer.concat([headerBuffer, chunk]);

                if(headerBuffer.length < 8) {
                    //if less than 8 dont push or pass the chunk out just call another chunk with callback() withot push
                    return callback()
                }

                const hex = headerBuffer.subarray(0, 8).toString("hex").toLocaleUpperCase();

                const isPng = hex.startsWith("89504E470D0A1A0A");
                const isJpg = hex.startsWith("FFD8FF");
                const isPdf = hex.startsWith("25504446");

                if(!isPng && !isJpg && !isPdf) {
                    return callback(new Error("IVALID_FILE_TYPE: Only PNG< JPEG, o PDF allowed"))
                }

                isValidated = true;
            //copy the concated bytes and free the container to free up space
                const firstBytes = headerBuffer;
                //clean the header buffer
                headerBuffer = Buffer.alloc(0);
                callback(null, firstBytes)
           },

        flush(callback){
            if(!isValidated) {
                return callback(new Error("INVALID_FILE_TYPE: File too small or empty"))
            }
            callback()
        }
    });
}

app.post("/api/upload/raw", async (request, response) => {
    const filename = (request.headers["x-file-name"] as string) || `upload-${Date.now()}.bin`;
    const savePath = path.join(process.cwd() ,"uploads", filename);
  
    try {
        await fs.mkdir(path.dirname(savePath), {recursive: true});
        
        const writeStream = fss.createWriteStream(savePath)
        await pipeline(request, createMagicByteValidator(), writeStream);
    console.log("file uploaded")
        response.status(201).json({
            message: "File upload failed!",
            savedAs: filename
        })
    } catch (err: any) {
        await fs.unlink(savePath).catch(() => {});

        if(err.code ==="ERR_STREAM_PREMATURE_CLOSE") {
            console.log("Client cancelled upload early")
        } else { 
            console.log("Upload failed:", err);
            if(!response.headersSent) {
                response.status(500).json({error: "Upload failed"})
            }
        }
    }
})




*/}

app.listen(port, () => {
    console.log(`Stream server ready on http://localhost:${port}`);


    logger.info(`Server running on http://localhost:${port}`)
    void cleanupOrphanedUploads();
    setInterval(() => {
        void cleanupOrphanedUploads();
    }, 60 * 60 * 1000);
})