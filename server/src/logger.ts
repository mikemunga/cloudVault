//PINO..
//1: plain console.log gives you no timestamp, no severity filter, and breaks across multiple lines when printimg stack traces, making it impossible to search when 1,000 requests run
//2: structured JSON logging(pino): Prints simgle-line JSON object ({"level" : "error", "time":"2026-12"-07T16:13:00.00z,"method":"post","url":"/api/files/confirm","err":{...}}) that hosting platforms automatically parse, timestamp and let you filter error by level or time
//1: npm install pino pino-http..the core structured logger
//2: pino-http: express middleware that auto logs every incoming HTTP req
//3:npm install -D pino-pretty..(dev only) formats JSON into readable , color-coded lines in your local vs Code treminal while keeping raw jJSON in production;

import pino from "pino";
const isProd = process.env.NODE_ENV === "production";

export const logger = pino({
    level: process.env.LOG_LEVEL || "info",
    timestamp: pino.stdTimeFunctions.isoTime,
    redact: ["req.headers.cookie", "req.headers.authorization"],
    ...(isProd
        ? {}
        :{
            transport: {
                target: "pino-pretty",
                options: {
                    colorize: true,
                    translateTime: "SYS:standard"
                }
            }
        }
    )
});
//1: timeStamp: pino.stdFunctions.isoTime..adds an exact ISO timestamp ie 2026-07T17:31.000z to each log
//redact: ["req.headers.cookie","req.headers.authorization"] auto masks JWT cookies and auth headers with "[Redacted]" so sensitev tokens never appear in logs
//isProd ? {} : {transport:....} uses pretty colored output on your windows laptop and first-single line JSON in production 