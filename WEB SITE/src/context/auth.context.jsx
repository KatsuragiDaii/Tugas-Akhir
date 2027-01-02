import { useNavigate } from "@solidjs/router";
import { createContext, createSignal, onCleanup, onMount, useContext } from "solid-js";
import { db } from "~/lib/db";
import { UseMsgCtx } from "./msg.context";

export const AuthCtx = createContext();

export function AuthCtxProv(props) {

    const navigate = useNavigate();
    const ITEM_NAME = "user"
    const [auth, setAuth] = createSignal({});
    const { setMsg } = UseMsgCtx()

    onMount(() => {
        const syncSession = event => {
            if (event.storageArea !== localStorage || (event.key !== ITEM_NAME && event.key !== null)) return;
            try { setAuth(JSON.parse(localStorage.getItem(ITEM_NAME)) || null); }
            catch { setAuth(null); }
        };
        window.addEventListener("storage", syncSession);
        onCleanup(() => window.removeEventListener("storage", syncSession));
    });

    const isLogin = () => {
        const ok = auth() && auth().username
        return ok
    }

    const saveSession = ({ id, name, role, token }) => {
        const item = { id, username: name, role, token };
        localStorage.setItem(ITEM_NAME, JSON.stringify(item));
        setAuth(item);
    };

    const login = (data) => {
        // console.log("auh.context,jsx:login",data);
        return db.user.login(data).then(
            response => {
                // console.log(response);
                if ( response.data && response.data.name  ) {
                    saveSession(response.data);
                    setMsg()
                    const backToUsers = new URLSearchParams(window.location.search).get("next") === "users";
                    navigate(backToUsers ? "/users" : "/dashboard", { replace: true });
                } else {
                    console.log("auth.context.jsx",response)
                    setMsg(
                        response.message
                    )
                }
            }
        ).catch(() => setMsg("Server login tidak dapat dijangkau. Coba lagi."));
    }

    const logout = () => {
        setAuth(null);
        localStorage.removeItem(ITEM_NAME);
    }

    const loadUser = () => {
        const promise = new Promise((resolve, reject) => {
            const storedUser = localStorage.getItem(ITEM_NAME);
            if (storedUser) {
                setAuth(JSON.parse(storedUser));
                resolve({ state: true, msg: "Load user session ok" })
            }
        });
        return promise;
    };

    return (
        <AuthCtx.Provider value={{ auth, login, saveSession, logout, isLogin, loadUser }}>
            {props.children}
        </AuthCtx.Provider>
    )
}

export function UseAuthCtx() {
    return useContext(AuthCtx);
}