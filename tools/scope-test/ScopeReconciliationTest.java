package com.familyhub.app.money.scope;
import java.util.*;
public final class ScopeReconciliationTest {
    static int checks;
    static void check(boolean v) { checks++; if (!v) throw new AssertionError("check " + checks); }
    static final String P="users/u/expenses/x", A="families/a/expenses/x", B="families/b/expenses/x";
    static final Set<String> F=Set.of("a","b");
    static final Set<String> ALL=Set.of("users/u/expenses","users/u/items","families/a/expenses","families/a/items","families/b/expenses","families/b/items");
    static Map<String,Object> row() { return new HashMap<>(Map.of("type","EXPENSE","title","Groceries","merchant","Shop","amountInr",200L,"dateMillis",1L)); }
    static Map<String,Object> pair(boolean source, boolean personal) {
        Map<String,Object> m=row();
        m.put("scopeSchema",1L); m.put("scopeKind",personal?"personal":"family"); m.put("scopeFamilyId",personal?"":"a");
        m.put("scopePersonalUid","u"); m.put("scopeLineageId","00000000-0000-4000-8000-000000000001"); m.put("scopeRevision",3L);
        m.put("scopeMoveId","a".repeat(64)); m.put("scopeMovedAt",123L);
        m.put("isDeleted",source);
        m.put(source?"scopeMovedToKind":"scopeMovedFromKind",personal?"family":"personal");
        m.put(source?"scopeMovedToFamilyId":"scopeMovedFromFamilyId",personal?"a":"");
        return m;
    }
    static ScopeReconciliation.Report scan(Map<String,Map<String,Object>> rows) { return ScopeReconciliation.scan("u",F,ALL,rows); }
    static long count(ScopeReconciliation.Report r, ScopeReconciliation.Kind k) {
        return r.findings.stream().filter(x->x.kind==k).count();
    }
    static void rejected(Runnable r) { try {r.run();throw new AssertionError("not rejected");}catch(IllegalArgumentException expected){checks++;} }
    public static void main(String[] args) {
        var r=scan(Map.of(P,row(),A,row(),B,row()));
        check(r.complete);check(count(r,ScopeReconciliation.Kind.SAME_ID)==1);check(count(r,ScopeReconciliation.Kind.BUSINESS_MATCH)==1);
        check(r.findings.get(0).paths.size()==3);
        check(count(scan(Map.of(P,row(),"families/a/expenses/y",row())),ScopeReconciliation.Kind.BUSINESS_MATCH)==1);
        check(count(scan(Map.of(P,row(),"families/a/expenses/y",row())),ScopeReconciliation.Kind.SAME_ID)==0);
        check(scan(Map.of(P,pair(true,true),A,pair(false,false))).findings.isEmpty());
        check(scan(Map.of(P,pair(false,true),A,pair(true,false))).findings.isEmpty());
        var newer=pair(false,false); newer.put("scopeRevision",5L);newer.put("title","Edited");
        check(scan(Map.of(P,pair(true,true),A,newer)).findings.isEmpty());
        newer.put("isDeleted",true);check(scan(Map.of(P,pair(true,true),A,newer)).findings.isEmpty());
        newer.put("scopeRevision",2L);check(count(scan(Map.of(P,pair(true,true),A,newer)),ScopeReconciliation.Kind.INCONSISTENT_PAIR)==1);
        check(count(scan(Map.of(P,pair(true,true))),ScopeReconciliation.Kind.MISSING_PAIR)==1);
        var partial=ScopeReconciliation.scan("u",F,Set.of("users/u/expenses"),Map.of(P,pair(true,true)));
        check(!partial.complete);check(count(partial,ScopeReconciliation.Kind.UNVERIFIED_PAIR)==1);
        check(partial.findings.get(0).paths.equals(List.of(P)));
        check(count(scan(Map.of(P,pair(true,true),A,row())),ScopeReconciliation.Kind.INCONSISTENT_PAIR)==1);
        var bad=pair(false,false);bad.put("scopeMoveId","b".repeat(64));
        check(count(scan(Map.of(P,pair(true,true),A,bad)),ScopeReconciliation.Kind.INCONSISTENT_PAIR)==1);
        bad.put("scopeMovedFromKind","family");check(count(scan(Map.of(P,pair(true,true),A,bad)),ScopeReconciliation.Kind.INCONSISTENT_PAIR)==1);
        var foreign=pair(false,false); foreign.put("scopePersonalUid","other");
        r=scan(Map.of(A,foreign));check(count(r,ScopeReconciliation.Kind.UNVERIFIED_PAIR)==1);
        check(r.findings.get(0).paths.equals(List.of(A)));
        var duplicate=pair(false,false);
        var duplicate2=pair(false,true);
        check(count(scan(Map.of(P,duplicate2,A,duplicate)),ScopeReconciliation.Kind.SAME_LINEAGE)==1);
        check(count(scan(Map.of(P,duplicate2,A,duplicate)),ScopeReconciliation.Kind.SAME_ID)==1);
        var malformed=row();malformed.put("scopeRevision",1L);check(count(scan(Map.of(P,malformed)),ScopeReconciliation.Kind.MALFORMED)==1);
        var legacyDeleted=row();legacyDeleted.put("isDeleted",true);check(scan(Map.of(P,row(),A,legacyDeleted)).findings.isEmpty());
        var diff=row();diff.put("amountInr",200.0);check(count(scan(Map.of(P,row(),A,diff)),ScopeReconciliation.Kind.BUSINESS_MATCH)==0);
        rejected(()->scan(Map.of("users/other/expenses/x",row())));
        rejected(()->scan(Map.of("families/c/expenses/x",row())));
        rejected(()->ScopeReconciliation.scan("u",F,Set.of("families/c/expenses"),Map.of()));
        rejected(()->ScopeReconciliation.scan("u",F,Set.of(),Map.of(P,row())));
        rejected(()->scan(Map.of("families/a/expenses/x/extra",row())));
        try {r.findings.clear();throw new AssertionError("mutable");}catch(UnsupportedOperationException expected){checks++;}
        System.out.println("ScopeReconciliationTest: "+checks+" checks passed");
    }
}
