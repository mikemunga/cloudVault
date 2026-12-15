
import { Request, Response, NextFunction} from "express";
import jwt from "jsonwebtoken";


export interface AuthPayload {
    userId: string;
    email: string;
}

//extending the existing Request Object types of express with the req payload...it locates the name space then call Its types that you want to extend..namespace is the holder of the types..declare global means  attach the AuthPayload globally not only here so anywhere the Request will be called t will remember our AuthPayload
declare global {
    namespace Express {
        interface Request {
            user?: AuthPayload;
        }
    }
}

//samesite looks at the domain (specifically the registrable domain like localhost or yourdomain.com and ignores port)
//hhttp://localhost:5173 vs http://localhost:300->samesite yes both localhost..http://vault.com vs https://vault.com->samesite yes..https://vercel.com.app vs https://onrender.com->samesite-no
//samesite:  "lax" sends the cookie only to the same sites
//samesite: "none" dont restrict send out to any site..now what protects us is the allowed origins in cors
const JWT_SECRET = process.env.JWT_SECRET!;
export const COOKIE_NAME = "vault_token";

//response cookie stampper logic
export function signAuthCookie(response: Response, payload: AuthPayload) {
    const token = jwt.sign(payload, JWT_SECRET, {expiresIn: "7d"});
    const isProd = process.env.NODE_ENV === "production"

    response.cookie(COOKIE_NAME, token, {
        httpOnly: true,
        secure : isProd,
        sameSite: isProd ? "none" : "lax",
        maxAge: 7 * 24 *  60 * 60 * 1000,
        path: "/"
    })
};

//authenticator
export function requireAuth (request: Request, response: Response, next: NextFunction) {
    const token = request.cookies?.[COOKIE_NAME];
    
    if(!token) {
        return response.status(401).json({error: "Unauthorized: please log in"})
    }

    try {
        const decoded = jwt.verify(token, JWT_SECRET) as AuthPayload;
        request.user = decoded;
        return next()
    } catch {
        return response.status(401).json({error: "Ivalid or expired session"})
    }
}