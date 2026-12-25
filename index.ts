import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const hash = async (value: string) => {
  const data = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("");
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const body = await req.json();
    const action = String(body.action || "");
    const url = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const db = createClient(url, serviceKey, { auth: { persistSession: false } });

    if (action === "create_quiz") {
      const token = String(body.owner_token || "");
      const quiz = body.quiz || {};
      if (token.length < 40) return json({ error: "Некорректный ключ владельца." }, 400);
      if (!quiz.title || !Array.isArray(quiz.questions) || quiz.questions.length < 5 || quiz.questions.length > 20)
        return json({ error: "Тест должен содержать от 5 до 20 вопросов." }, 400);
      for (const q of quiz.questions) {
        if (typeof q.question !== "string" || q.question.length > 150 ||
            !Array.isArray(q.options) || q.options.length < 2 || q.options.length > 4 ||
            !Number.isInteger(q.correct_index) || q.correct_index < 0 || q.correct_index >= q.options.length ||
            q.options.some((o: unknown) => typeof o !== "string" || !o.trim() || o.length > 90))
          return json({ error: "Проверь вопросы и варианты ответов." }, 400);
      }
      const { data, error } = await db.from("friendship_quizzes").insert({
        owner_token_hash: await hash(token),
        title: String(quiz.title).slice(0, 60),
        owner_name: String(quiz.owner_name || "Друг").slice(0, 32),
        questions: quiz.questions,
      }).select("id").single();
      if (error) throw error;
      return json({ quiz_id: data.id });
    }

    if (action === "get_quiz") {
      const id = String(body.quiz_id || "");
      const { data, error } = await db.from("friendship_quizzes")
        .select("id,title,owner_name,questions").eq("id", id).single();
      if (error || !data) return json({ error: "Тест не найден." }, 404);
      const safeQuestions = (data.questions as any[]).map(q => ({
        question: q.question, options: q.options,
      }));
      return json({ quiz: { id: data.id, title: data.title, owner_name: data.owner_name, questions: safeQuestions } });
    }

    if (action === "submit_result") {
      const id = String(body.quiz_id || "");
      const name = String(body.friend_name || "Аноним").trim().slice(0, 32) || "Аноним";
      if (!Array.isArray(body.answers) || body.answers.length < 5 || body.answers.length > 20)
        return json({ error: "Некорректный набор ответов." }, 400);
      const { data: quiz, error: qErr } = await db.from("friendship_quizzes").select("questions").eq("id", id).single();
      if (qErr || !quiz) return json({ error: "Тест не найден." }, 404);
      const questions = quiz.questions as any[];
      if (body.answers.length !== questions.length) return json({ error: "Количество ответов не совпадает." }, 400);
      for (let i = 0; i < questions.length; i++) {
        if (!Number.isInteger(body.answers[i]) || body.answers[i] < 0 || body.answers[i] >= questions[i].options.length)
          return json({ error: "В ответах обнаружено некорректное значение." }, 400);
      }
      const correct = questions.reduce((sum, q, i) => sum + (body.answers[i] === q.correct_index ? 1 : 0), 0);
      const score = Math.round(correct / questions.length * 100);
      const { error } = await db.from("friendship_results").insert({
        quiz_id: id, friend_name: name, score, answers: body.answers,
      });
      if (error) throw error;
      return json({ ok: true, score });
    }

    if (action === "owner_results") {
      const token = String(body.owner_token || "");
      if (token.length < 40) return json({ error: "Ключ владельца неверный." }, 401);
      const tokenHash = await hash(token);
      const { data: quiz, error: qErr } = await db.from("friendship_quizzes")
        .select("id,title,owner_name,questions").eq("owner_token_hash", tokenHash).single();
      if (qErr || !quiz) return json({ error: "Не найден тест для этого ключа. Проверь, что ввёл правильный ключ." }, 401);
      const { data: results, error } = await db.from("friendship_results")
        .select("id,friend_name,score,answers,created_at")
        .eq("quiz_id", quiz.id).order("score", { ascending: false }).order("created_at", { ascending: true }).limit(200);
      if (error) throw error;
      return json({ quiz: { id: quiz.id, title: quiz.title, owner_name: quiz.owner_name, questions: quiz.questions }, results: results || [] });
    }

    return json({ error: "Неизвестное действие." }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: "Внутренняя ошибка сервера. Попробуй позже." }, 500);
  }
});