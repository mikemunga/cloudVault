import {  Router} from "express";
import bcrypt from "bcryptjs";
import { pool } from "./db.js";
import {  z } from "zod"
import { requireAuth, signAuthCookie } from "./authMiddleware.js";
import { authLimiter } from "./rateLimit.js";
const JWT_SECRET = process.env.JWT_SECRET
if (!JWT_SECRET) {
    throw new Error("Missing JWT_SECRET environment variable");
} 





//in typescript all your types (string, number , interface user) vanish completetly when compiled to js, at runtime, request.body coming ovr HTTp from user's browser is pure any-an attacker could send {email: 12345, password: null} or {} and crash the server
//ZOD bridges the gap
//1: You write one schema (z.object({ ... }))
//2: At runtime, Zod validates and cleans the rwa JSON data;
//3: At compile time tsc auto reads the exact type from that schema parsed.data is guranteed to be {email: string; password: string} 

//2: WHY WE ALWAYS USE .safeParse() Insted of .parse() in expess
//a schema.parse(input)->what happens on invalid input..throws an exception (ZodError)-if uncaught, it jumps to catch block (500 Internal Server Error) instead of 400 bad request-> when to use it..startup config files (process.env) where yu want the server to crash immediately if secret is missing

//b: schem.safeParse(input)->never throws. Returns {sucess: true, data} or {success: false, error}->when to use..Every Express route (request.body, request.params, request.query) so on cleanly return 400 Bad Request;


// ANATOMY OF parsed.errors.issues...
//when parsed.success is false, Typescript narrows parsed so parsed.error.issues is an array of structured validation failures

//Zod: it is like a runtime typescript that actually executes when js code runs in the server
//regular ts only checks code while you are typing in vs code, once compilied those checks vanish


export const authRouter = Router();
//z.object({...}) is my runtime interface now
//zod has a built-in validator for all js & ts data type
//1: strings z.string().min(1).max(25) ,z.email(),z.uuid(),z.url()
//2:Numbers z.number().int().positive()...(ie sizeBytes:z.number().positive().max(100 * 1024 * 1024)
//3:Booleans: z.boolean() ie(isPublic: z.boolean().default(false))
//4:Enums (Exact Allowed Values):z.enum(["inline", "attachment"])
//6:Arrays & Nested Objects: z.array(z.uuid()).min(1).max(100)
//7:Optional vs Nullable
//.optional()->string|undefined (key can be omitted)
//.nullable()->string|null (key can explicitly be null)

//z.coerce.number() coercing "42" converts it to number
//if you write .min(8, "short pass") you are technically overriding zod's built-in technical message with a nice message for your ui

const registerSchema = z.object({
    email: z.email("Valid email required").trim().toLowerCase(),
    password: z
    .string()
    .min(8, "Password must be atleast 8 characters ")
    .max(128, "Password must be at most 128 chars.")
});

const loginSchema = z.object({
    email: z.email().max(255),
    password: z.string().min(1).max(128),
});-

authRouter.post("/register", authLimiter, async (request, response) => {
    
     try {
        const parsed = registerSchema.safeParse(request.body);

        if(!parsed.success) {
            return response.status(400).json({error: parsed.error.issues[0]?.message});
        }
        
        const { email, password} = parsed.data;
        const passwordHash = await bcrypt.hash(password, 12);

        const result = await pool.query(
            `INSERT INTO users (email, password_hash)
             VALUES ($1, $2)
             RETURNING id, email, created_at
            `,
            [email, passwordHash]
        )
        
        const user = result.rows[0];
        signAuthCookie(response, {userId: user.id, email: user.email});

        return response.status(201).json({userId: user.id, email: user.email})
     } catch (err: any) {
        if(err.code === "23505") {
            return response.status(409).json({error: "Unable to create an account with this email. Try signing in instead"});
        }
        console.error("Register error:", err);
        return response.status(500).json({error: "Registration failed"});
     }
});



authRouter.post("/login", authLimiter, async (request, response) => {
    
    try {
        const parsed = loginSchema.safeParse(request.body);
        
        if(!parsed.success) {
            return response.status(400).json({error: "Ivalid email or password"})
        }
        const { email, password } = parsed.data;
        const normalizedEmail = email.toLocaleLowerCase().trim();
        
        const result = await pool.query(
            ` SELECT id, email, password_hash FROM users WHERE email = $1`,
            [normalizedEmail]
        )
    
        const user = result.rows[0];
        if(!user) {
            return response.status(401).json({error: "Invalid email or password"})
        }

        const isValidPassword = await bcrypt.compare(password, user.password_hash)

        if(!isValidPassword) {
            return response.status(401).json({error: "Invalid email or password"})
        }
        signAuthCookie(response, {userId: user.id, email: user.email});

        return response.json({id: user.id, email: user.email})
    } catch (err) {
        console.log(err)
        return response.status(500).json({error: "Internal server error"})
    }
})


authRouter.get("/me", requireAuth, (request, response) => {
    return response.json({
        user: {
            id: request.user?.userId,
            email: request.user?.email,
        }
    })
});


authRouter.post("/logout", (request, response) => {
    response.clearCookie("vault_token", {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
        path: "/"
    })
    return response.json({ message: "logged out"})
})